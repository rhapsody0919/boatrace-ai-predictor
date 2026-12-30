#!/usr/bin/env node
/**
 * Supabase の 5xx（DB が原因の失敗）では中継（/api/sb）と /api/predictions が印を付け、画面の fetch が直に読み直さないことを守る（ADR-0116 決定4）。
 *
 * 守るもの:
 * - 上流が status >= 500 のときだけ x-sb-relay-upstream に上流の status を付ける。失敗の応答は no-store
 * - 印の付いた応答は直の読みが0回。supabase-js では例外になり（データなしにしない）、上流の error code が残る
 * - 上流の 4xx・届かない・設定の漏れには印を付けず、直の読みの回数は今までどおり
 * - 502 の本文に上流の文・内部の URL・鍵を出さない
 * /api/predictions の失敗を画面が受ける所は e2e/predictions-upstream-failure.spec.js が見る。
 */
process.env.TZ = "UTC";
process.env.VITE_SUPABASE_URL = "https://example.supabase.test";
process.env.VITE_SUPABASE_ANON_KEY = "anon-test-key";

import { createClient } from "@supabase/supabase-js";
import { createRelayHandler } from "../../api/_lib/sbRelay.js";
import { createRelayFetch } from "../../src/pure/relayFetch.js";

const { default: predictions } = await import("../../api/predictions/[date].js");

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
const MARK = "x-sb-relay-upstream";
const SECRETS = /example\.supabase|anon-test-key|select \*|secret/;

// 偽の Supabase。status が 0 は届かない
let upstreamStatus = 500;
let upstreamBody = "";
globalThis.fetch = async () => {
  if (upstreamStatus === 0) throw new Error(`connect failed ${SB} anon-test-key`);
  return new Response(upstreamBody, { status: upstreamStatus, headers: { "content-type": "application/json" } });
};
console.error = () => {}; // 関数が出す失敗のログ（期待した失敗）を出さない

const tableHandler = createRelayHandler("table", "sbRelayTable");
let directCalls = 0;
const screenFetch = createRelayFetch(
  async (url, init) => {
    if (String(url).startsWith(RELAY)) return tableHandler(new Request(String(url), init));
    directCalls += 1;
    return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
  },
  RELAY,
  () => {},
);

async function viaScreen(status, body = "") {
  upstreamStatus = status;
  upstreamBody = body;
  directCalls = 0;
  return screenFetch(`${SB}/rest/v1/venues`, {});
}

// 1. 中継: 上流の 5xx は印つきで、直に読まない
const TIMEOUT = JSON.stringify({ code: "57014", message: "secret select * from x", hint: SB });
for (const status of [500, 502, 503, 504, 522]) {
  const res = await viaScreen(status, TIMEOUT);
  const text = await res.text();
  check(`中継 ${status}: status と印`, [res.status, res.headers.get(MARK)], [502, String(status)]);
  check(`中継 ${status}: 直の読み`, directCalls, 0);
  check(`中継 ${status}: no-store`, res.headers.get("cache-control"), "no-store");
  check(`中継 ${status}: error code を残す`, JSON.parse(text).code, "57014");
  check(`中継 ${status}: 上流の文・URL を出さない`, SECRETS.test(text), false);
}
for (const [label, body] of [["JSON でない", "<html>secret</html>"], ["code が文", '{"code":"secret select * from x"}']]) {
  const text = await (await viaScreen(500, body)).text();
  check(`本文が${label}: code を出さない`, [Object.hasOwn(JSON.parse(text), "code"), SECRETS.test(text)], [false, false]);
}
{
  upstreamStatus = 500;
  upstreamBody = TIMEOUT;
  directCalls = 0;
  const client = createClient(SB, "anon-test-key", { global: { fetch: screenFetch } });
  const { data, error } = await client.from("venues").select("code");
  check("supabase-js は失敗にする", [data, error?.code, error?.message], [null, "57014", "upstream 500"]);
  check("supabase-js でも直に読まない", directCalls, 0);
}

// 2. 中継: 印の無い応答は今までどおり（PostgREST の 4xx はそのまま返す。403 と届かないは直へ1回）
for (const [status, relayStatus, direct] of [[401, 401, 0], [403, 403, 1], [404, 404, 0], [429, 429, 0]]) {
  upstreamStatus = status;
  upstreamBody = "{}";
  const raw = await tableHandler(new Request(`${RELAY}/rest/v1/venues`));
  check(`中継 ${status}: 印なし・no-store`, [raw.status, raw.headers.get(MARK), raw.headers.get("cache-control")], [relayStatus, null, "no-store"]);
  await viaScreen(status, "{}");
  check(`中継 ${status}: 直の読み`, directCalls, direct);
}
{
  const res = await viaScreen(0);
  check("届かない: 直の読み", [directCalls, res.status], [1, 200]);
  const raw = await tableHandler(new Request(`${RELAY}/rest/v1/venues`));
  const text = await raw.text();
  check("届かない: 502・印なし・no-store", [raw.status, raw.headers.get(MARK), raw.headers.get("cache-control")], [502, null, "no-store"]);
  check("届かない: URL・鍵を出さない", SECRETS.test(text), false);
}
{
  delete process.env.VITE_SUPABASE_URL;
  await viaScreen(500);
  check("設定の漏れ: 直の読み", directCalls, 1);
  process.env.VITE_SUPABASE_URL = SB;
}

// 3. /api/predictions: 上流の 5xx だけに印。失敗は no-store
for (const [status, mark] of [[500, "500"], [503, "503"], [401, null], [403, null], [404, null], [429, null], [0, null]]) {
  upstreamStatus = status;
  upstreamBody = TIMEOUT;
  const res = await predictions(new Request("https://www.boat-ai.jp/api/predictions/2026-09-22?light=true"));
  check(`predictions ${status}: status・印・no-store`, [res.status, res.headers.get(MARK), res.headers.get("cache-control")], [500, mark, "no-store"]);
}

if (failures.length > 0) {
  process.stdout.write(`verify-sb-relay-upstream-failure: ${failures.length}/${checked} 件が期待と違う\n`);
  for (const f of failures) process.stdout.write(`  - ${f}\n`);
  process.exit(1);
}
console.log(`verify-sb-relay-upstream-failure: OK（${checked} 件）`);
