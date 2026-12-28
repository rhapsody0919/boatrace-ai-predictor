#!/usr/bin/env node
/**
 * RPC の中継（ADR-0116）が、当日の値の混じらない許可の RPC だけを決まった形の GET にし、許可の外の関数・引数を拒むことを守る。
 *
 * 守るもの:
 * - 引数の順・数と文字の違いで CDN のキーが割れない。null・余り・不足・形の違う値は中継せず直の POST のまま
 * - 中継はその決まった形と違うクエリ（順・重複・余り・印・値の形）を拒み、Supabase へ送らない
 * - 当日の直前情報・結果が返りに混じる RPC は中継しない。基準の日が JST の今日より後の呼び出しは CDN に置かない
 * - 本物の supabase-js の rpc() が中継を通っても直と同じ結果。上流の 5xx は直に読まず、中継が拒んだら元の POST で直へ1回
 */
process.env.TZ = "UTC";
process.env.VITE_SUPABASE_URL = "https://example.supabase.test";
process.env.VITE_SUPABASE_ANON_KEY = "anon-test-key";

import { createClient } from "@supabase/supabase-js";
import { createRelayHandler, relayCacheControl } from "../../api/_lib/sbRelay.js";
import { createRelayFetch, toRelayRequest } from "../../src/pure/relayFetch.js";

const failures = [];
let checked = 0;
function check(label, actual, expected) {
  checked += 1;
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(`${label}: 期待 ${JSON.stringify(expected)} / 実際 ${JSON.stringify(actual)}`);
  }
}

const SB = "https://example.supabase.test";
const RELAY = "https://www.boat-ai.jp/api/sb";
const FN = "get_course_win_rate_baseline";
const URL_OK = `${RELAY}/rest/v1/rpc/${FN}?p_race_date=2026-10-11&p_venue_code=1`;

// 1. 画面の書き換え
const post = (name, body, headers = {}) =>
  toRelayRequest(`${SB}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) }, RELAY)?.url ?? null;
check("許可の RPC は GET", post(FN, { p_race_date: "2026-10-11", p_venue_code: 1 }), URL_OK);
check("引数の順と型が違っても同じキー", post(FN, { p_venue_code: "1", p_race_date: "2026-10-11" }), URL_OK);
for (const [label, args] of [
  ["null（全国）", { p_race_date: "2026-10-11", p_venue_code: null }],
  ["不足", { p_race_date: "2026-10-11" }],
  ["余り", { p_race_date: "2026-10-11", p_venue_code: 1, p_extra: 1 }],
  ["別の名前", { p_race_date: "2026-10-11", p_venue: 1 }],
  ["ゼロ埋めの会場", { p_race_date: "2026-10-11", p_venue_code: "01" }],
  ["配列", { p_race_date: "2026-10-11", p_venue_code: [1] }],
  ["クエリを足す値", { p_race_date: "2026-10-11&a=1", p_venue_code: 1 }],
]) {
  check(`中継しない: ${label}`, post(FN, args), null);
}
check("count の指定は中継しない", post(FN, { p_race_date: "2026-10-11", p_venue_code: 1 }, { Prefer: "count=exact" }), null);
check(".range() 等のクエリが付けば中継しない", toRelayRequest(`${SB}/rest/v1/rpc/${FN}?limit=1`, { method: "POST", body: "{}" }, RELAY), null);
// 当日の直前情報・結果が返りに混じる RPC（SQL の定義で確かめた）と、当日の一覧
const EXCLUDED = [
  "get_racer_scoped_race_rows",
  "get_racer_front_taking_counts",
  "get_race_st_predictability",
  "get_race_exhibition_trend",
  "get_race_return_rate",
  "get_race_technique_profile",
  "get_motor_power_sums",
  "get_today_races",
  "get_racer_runs",
];
const rpcHandler = createRelayHandler("rpc", "sbRelayFn");
let upstreamStatus = 200;
const seen = [];
globalThis.fetch = async (url, init) => {
  seen.push({ url: String(url), method: init.method });
  return new Response('{"terms":[]}', { status: upstreamStatus, headers: { "content-type": "application/json" } });
};
for (const name of EXCLUDED) {
  check(`中継しない（画面）: ${name}`, post(name, { p_race_id: "2026-10-11-01-01" }), null);
  const res = await rpcHandler(new Request(`${RELAY}/rest/v1/rpc/${name}?p_race_id=2026-10-11-01-01`));
  check(`中継しない（関数）: ${name}`, [res.status, res.headers.get("x-sb-relay-reject")], [404, "not_allowed"]);
}

// 2. 中継の受け
for (const [label, query] of [
  ["順が違う", "p_venue_code=1&p_race_date=2026-10-11"],
  ["余り", "p_race_date=2026-10-11&p_venue_code=1&x=1"],
  ["重複", "p_race_date=2026-10-11&p_venue_code=1&p_venue_code=2"],
  ["不足", "p_race_date=2026-10-11"],
  ["引数なし", ""],
  ["印", "p_race_date=2026-10-11&p_venue_code=1&__a=o"],
  ["符号化した値", "p_race_date=2026-10-11&p_venue_code=%31"],
  ["値の後ろの =", "p_race_date=2026-10-11=x&p_venue_code=1"],
  ["会場の外の値", "p_race_date=2026-10-11&p_venue_code=25"],
]) {
  const res = await rpcHandler(new Request(`${RELAY}/rest/v1/rpc/${FN}?${query}`));
  check(`拒む: ${label}`, [res.status, res.headers.get("x-sb-relay-reject"), res.headers.get("cache-control")], [400, "param", "no-store"]);
}
check("拒んだ要求は Supabase へ送らない", seen, []);
{
  const res = await rpcHandler(new Request(`${URL_OK}&sbRelayFn=${FN}`));
  check("Vercel が足す値は送らない", seen, [{ url: `${SB}/rest/v1/rpc/${FN}?p_race_date=2026-10-11&p_venue_code=1`, method: "GET" }]);
  check("成功は 200", res.status, 200);
}

// 3. TTL（JST 10/12 06:00 = UTC 10/11 21:00）
const MORNING = Date.parse("2026-10-11T21:00:00Z");
const cc = (asOfDate) => relayCacheControl({ tier: "daily", raceIdValues: [], asOfDate }, '{"terms":[]}', MORNING);
const DAILY = "public, max-age=0, s-maxage=600, stale-while-revalidate=600, stale-if-error=3600";
check("当日の基準は日次", cc("2026-10-12"), DAILY);
check("過去の基準は日次", cc("2026-10-01"), DAILY);
check("先の日付は置かない", cc("2026-10-13"), "no-store");

// 4. 本物の supabase-js → 振り分け → 中継 → 偽の Supabase
const calls = [];
let relayOverride = null;
const screenFetch = createRelayFetch(
  async (url, init) => {
    const relayed = String(url).startsWith(RELAY);
    calls.push(`${relayed ? "relay" : "direct"} ${init?.method}`);
    if (relayed) return relayOverride ?? rpcHandler(new Request(String(url), init));
    return new Response('{"terms":[]}', { status: 200, headers: { "content-type": "application/json" } });
  },
  RELAY,
  () => {},
);
const client = createClient(SB, "anon-test-key", { global: { fetch: screenFetch } });
const run = () => client.rpc(FN, { p_race_date: "2026-01-02", p_venue_code: 1 });
{
  const { data, error } = await run();
  check("rpc の結果が直と同じ", [data, error, calls], [{ terms: [] }, null, ["relay GET"]]);
}
{
  upstreamStatus = 500;
  calls.length = 0;
  const { error } = await run();
  check("上流の 5xx は失敗にし、直に読まない", [Boolean(error), calls], [true, ["relay GET"]]);
}
{
  relayOverride = new Response("{}", { status: 404, headers: { "x-sb-relay-reject": "not_allowed" } });
  calls.length = 0;
  const { error } = await run();
  check("中継が拒んだら元の POST で直へ1回（中継の一覧から消したときの戻り）", [error, calls], [null, ["relay GET", "direct POST"]]);
}

if (failures.length > 0) {
  console.error(`verify-sb-relay-rpc: ${failures.length}/${checked} 件が期待と違う`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`verify-sb-relay-rpc: OK（${checked} 件）`);
