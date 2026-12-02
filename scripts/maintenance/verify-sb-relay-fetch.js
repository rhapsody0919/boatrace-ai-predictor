#!/usr/bin/env node
/**
 * 画面の振り分け（src/pure/relayFetch.js、ADR-0116 段2）が、許可の表の読み取りだけを中継へ回し、supabase-js の形（.single・count・head）が中継を通っても同じ結果になることを守る。
 *
 * 守るもの:
 * - 画面の許可の表と中継の許可の表（api/_lib/sbRelay.js）が同じ
 * - 書き込み・許可の外の表・RPC・知らない Accept/Prefer は直のまま。鍵の header を中継へ送らない
 * - 中継の 5xx・403・414・自分で拒んだ印・届かないときは1回だけ直で取り直し、PostgREST の 4xx は取り直さない。呼び手が止めた要求は取り直さない
 * - 本物の supabase-js の client に振り分けの fetch を渡し、中継の handler（偽の Supabase の前）を通して select・.single()・count・head の結果が直と同じ
 */
process.env.TZ = "UTC";
process.env.VITE_SUPABASE_URL = "https://example.supabase.test";
process.env.VITE_SUPABASE_ANON_KEY = "anon-test-key";

import { createClient } from "@supabase/supabase-js";
import { RELAY_TABLES as API_TABLES, createRelayHandler } from "../../api/_lib/sbRelay.js";
import {
  RELAY_TABLES,
  createRelayFetch,
  needsDirectRetry,
  toRelayRequest,
} from "../../src/pure/relayFetch.js";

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

// 1. 許可の表がそろっている
check("画面と中継の許可の表", [...RELAY_TABLES].sort(), Object.keys(API_TABLES).sort());

// 2. 書き換え
const rr = (url, init) => toRelayRequest(url, init, RELAY);
check("許可の表の GET", rr(`${SB}/rest/v1/venues?select=code`, { headers: { apikey: "k", Authorization: "Bearer k" } }), {
  url: `${RELAY}/rest/v1/venues?select=code`,
  init: { method: "GET" },
});
check("single は __a=o", rr(`${SB}/rest/v1/venues?code=eq.1`, { headers: { Accept: "application/vnd.pgrst.object+json" } })?.url, `${RELAY}/rest/v1/venues?code=eq.1&__a=o`);
check("count と HEAD", rr(`${SB}/rest/v1/race_series?select=*`, { method: "HEAD", headers: { Prefer: "count=exact" } })?.url, `${RELAY}/rest/v1/race_series?select=*&__p=exact&__h=1`);
check("書き込みは直", rr(`${SB}/rest/v1/venues`, { method: "POST" }), null);
check("許可の外の表は直", rr(`${SB}/rest/v1/race_entries?select=*`, {}), null);
check("RPC は直", rr(`${SB}/rest/v1/rpc/get_today_races`, { method: "GET" }), null);
check("auth は直", rr(`${SB}/auth/v1/user`, {}), null);
check("知らない Accept は直", rr(`${SB}/rest/v1/venues`, { headers: { Accept: "text/csv" } }), null);
check("知らない Prefer は直", rr(`${SB}/rest/v1/venues`, { headers: { Prefer: "return=representation" } }), null);

// 3. 取り直す応答
const res = (status, headers = {}) => new Response(null, { status, headers });
check("5xx は取り直す", needsDirectRetry(res(502)), true);
check("関門の 403 は取り直す", needsDirectRetry(res(403)), true);
check("414 は取り直す", needsDirectRetry(res(414)), true);
check("自分で拒んだ印は取り直す", needsDirectRetry(res(400, { "x-sb-relay-reject": "param" })), true);
check("PostgREST の 400 は取り直さない", needsDirectRetry(res(400)), false);
check("200 は取り直さない", needsDirectRetry(res(200)), false);

// 4. 取り直しの流れ
{
  const calls = [];
  const fallbacks = [];
  let relayStatus = 503;
  const base = async (url) => {
    calls.push(String(url).startsWith(RELAY) ? "relay" : "direct");
    if (String(url).startsWith(RELAY)) {
      if (relayStatus === 0) throw new Error("offline");
      return res(relayStatus);
    }
    return new Response("[]", { status: 200 });
  };
  const f = createRelayFetch(base, RELAY, (r) => fallbacks.push(r));
  await f(`${SB}/rest/v1/venues`, {});
  check("5xx の後に直で1回", calls, ["relay", "direct"]);
  relayStatus = 0;
  calls.length = 0;
  await f(`${SB}/rest/v1/venues`, {});
  check("届かない後に直で1回", calls, ["relay", "direct"]);
  check("取り直しを知らせる", fallbacks.length, 2);
  relayStatus = 400;
  calls.length = 0;
  const r400 = await f(`${SB}/rest/v1/venues`, {});
  check("PostgREST の 400 はそのまま返す", [calls, r400.status], [["relay"], 400]);
  relayStatus = 0;
  calls.length = 0;
  const ac = new AbortController();
  ac.abort();
  let threw = false;
  try {
    await f(`${SB}/rest/v1/venues`, { signal: ac.signal });
  } catch {
    threw = true;
  }
  check("止めた要求は取り直さない", [threw, calls], [true, ["relay"]]);
}

// 5. 本物の supabase-js → 振り分け → 中継の handler → 偽の Supabase。直と同じ結果か
const ROWS = [{ code: 1, name: "桐生" }, { code: 2, name: "戸田" }];
const seenByFakeSupabase = [];
function fakeSupabase(url, init) {
  const u = new URL(String(url));
  const headers = new Headers(init?.headers);
  seenByFakeSupabase.push({ url: u.pathname + u.search, apikey: headers.get("apikey") });
  const one = headers.get("accept") === "application/vnd.pgrst.object+json";
  const body = one ? JSON.stringify(ROWS[0]) : JSON.stringify(ROWS);
  const out = { "content-type": "application/json" };
  if (headers.get("prefer") === "count=exact") out["content-range"] = "0-1/2";
  return new Response((init?.method ?? "GET") === "HEAD" ? null : body, { status: 200, headers: out });
}
globalThis.fetch = async (url, init) => fakeSupabase(url, init);
const throughRelay = async (url, init) => {
  if (String(url).startsWith(RELAY)) {
    return tableHandler(new Request(String(url).replace(RELAY, "https://www.boat-ai.jp/api/sb"), init));
  }
  return fakeSupabase(url, init);
};
// 入口のファイル（api/sb/rest/v1/[sbRelayTable].js）は1行の組み立てだけで、その確かめは verify-sb-relay.js が持つ
const tableHandler = createRelayHandler("table", "sbRelayTable");
const fallbacks = [];
const relayed = createClient(SB, "anon-test-key", {
  global: { fetch: createRelayFetch(throughRelay, RELAY, (r) => fallbacks.push(r)) },
});
const direct = createClient(SB, "anon-test-key", { global: { fetch: fakeSupabase } });
for (const [label, run] of [
  ["select", (c) => c.from("venues").select("code,name").order("code")],
  ["single", (c) => c.from("venues").select("code,name").eq("code", 1).single()],
  ["count", (c) => c.from("venues").select("code", { count: "exact" })],
  ["head", (c) => c.from("venues").select("code", { count: "exact", head: true })],
]) {
  seenByFakeSupabase.length = 0;
  const a = await run(relayed);
  const viaRelay = seenByFakeSupabase.slice();
  const b = await run(direct);
  check(`${label}: 結果が直と同じ`, [a.data, a.count, a.error], [b.data, b.count, b.error]);
  check(`${label}: 中継の後の Supabase は印なし・関数の鍵`, viaRelay.length > 0 && viaRelay.every((s) => !/__[aph]=/.test(s.url) && s.apikey === "anon-test-key"), true);
}
check("取り直しは起きない", fallbacks, []);

if (failures.length > 0) {
  console.error(`verify-sb-relay-fetch: ${failures.length}/${checked} 件が期待と違う`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`verify-sb-relay-fetch: OK（${checked} 件）`);
