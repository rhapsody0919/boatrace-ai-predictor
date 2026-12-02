#!/usr/bin/env node
/**
 * 画面の読み取りの中継（api/_lib/sbRelay.js、ADR-0116）が、許可の表の GET だけを印を外して中継し、表の区分の Cache-Control を付けることを守る。
 *
 * 守るもの:
 * - 許可の外の表・関数は 404、GET・HEAD 以外は 405、壊れたクエリ・許可の外の引数・埋め込みは 400。自分で拒んだ応答だけに x-sb-relay-reject
 * - Accept・Prefer・HEAD の印（__a・__p・__h）と Vercel が足す動的パスの値は Supabase へ送らず、header に戻す
 * - 匿名キーは関数が付け、x-client-info: boatai-sb-relay を付ける。返す header は許可の一覧だけ（content-encoding・set-cookie を返さない）
 * - TTL: 日次 600・不変 3600、race_id が全部 JST の昨日なら 3600・それより前は 21600、0件は 15。JST 0〜9時に当日を過去にしない
 * - Supabase の 5xx・届かないは 502・no-store（データなしにしない）。PostgREST 自身の 4xx は status のまま no-store で印なし
 * 関数のファイルの本文を読まず、default export の handler を偽の fetch・時計で呼び、応答で見る。
 */
process.env.TZ = "UTC";
process.env.VITE_SUPABASE_URL = "https://example.supabase.test";
process.env.VITE_SUPABASE_ANON_KEY = "anon-test-key";

const { default: tableHandler } = await import("../../api/sb/rest/v1/[sbRelayTable].js");
const { default: rpcHandler } = await import("../../api/sb/rest/v1/rpc/[sbRelayFn].js");
const { RELAY_TABLES, TIERS, decideRelay, relayCacheControl } = await import("../../api/_lib/sbRelay.js");

const failures = [];
let checked = 0;
function check(label, actual, expected) {
  checked += 1;
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(`${label}: 期待 ${JSON.stringify(expected)} / 実際 ${JSON.stringify(actual)}`);
  }
}

const ORIGIN = "https://www.boat-ai.jp/api/sb/rest/v1";
let lastFetch = null;
let nextUpstream = () => new Response("[]", { status: 200 });
globalThis.fetch = async (url, init) => {
  lastFetch = { url: String(url), init };
  return nextUpstream();
};

async function call(handler, path, { method = "GET", headers = {} } = {}) {
  lastFetch = null;
  const res = await handler(new Request(`${ORIGIN}${path}`, { method, headers }));
  return { res, body: method === "HEAD" ? "" : await res.text() };
}

// 1. 区分の表と許可の表がそろっている
for (const [table, tier] of Object.entries(RELAY_TABLES)) {
  check(`区分がある: ${table}`, Object.hasOwn(TIERS, tier), true);
}

// 2. 拒む物（Supabase へは送らない）
for (const [label, handler, path, method, status, reason] of [
  ["POST は 405", tableHandler, "/venues", "POST", 405, "method"],
  ["許可の外の表は 404", tableHandler, "/race_entries?race_id=eq.2026-12-01-01-01", "GET", 404, "not_allowed"],
  ["許可の外の関数は 404", rpcHandler, "/rpc/get_today_races", "GET", 404, "not_allowed"],
  ["rpc の口は表の許可を使わない", rpcHandler, "/rpc/venues", "GET", 404, "not_allowed"],
  ["許可の外の印の値は 400", tableHandler, "/venues?__a=x", "GET", 400, "accept"],
  ["Prefer の許可の外は 400", tableHandler, "/venues?__p=return%3Drepresentation", "GET", 400, "prefer"],
  ["列の名前でない引数は 400", tableHandler, "/venues?data-%3Ex=eq.1", "GET", 400, "param"],
  ["許可の外の表の埋め込みは 400", tableHandler, "/race_series?select=*,race_entries(*)", "GET", 400, "embed"],
  ["値の無い組は 400", tableHandler, "/venues?select=*&", "GET", 400, "malformed_query"],
  ["壊れた % は 400", tableHandler, "/venues?code=eq.%E0%A4", "GET", 400, "malformed_query"],
]) {
  const { res } = await call(handler, path, { method });
  check(`${label}: status`, res.status, status);
  check(`${label}: 印`, res.headers.get("x-sb-relay-reject"), reason);
  check(`${label}: no-store`, res.headers.get("cache-control"), "no-store");
  check(`${label}: Supabase へ送らない`, lastFetch, null);
}

// 3. 中継: 印と動的パスの値を外し、header に戻す
nextUpstream = () =>
  new Response('[{"code":1}]', {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-range": "0-0/24",
      "content-encoding": "gzip",
      "set-cookie": "__cf_bm=x",
    },
  });
{
  const { res, body } = await call(
    tableHandler,
    "/venues?sbRelayTable=venues&select=code,name&code=eq.1&__a=o&__p=exact",
    { headers: { apikey: "browser-key", authorization: "Bearer browser-key" } },
  );
  check("中継の行き先", lastFetch.url, "https://example.supabase.test/rest/v1/venues?select=code,name&code=eq.1");
  const sent = lastFetch.init.headers;
  check("匿名キーは関数の物", [sent.apikey, sent.Authorization], ["anon-test-key", "Bearer anon-test-key"]);
  check("Accept を戻す", sent.Accept, "application/vnd.pgrst.object+json");
  check("Prefer を戻す", sent.Prefer, "count=exact");
  check("印を付ける", sent["x-client-info"], "boatai-sb-relay");
  check("本文をそのまま", body, '[{"code":1}]');
  check("不変の表は 3600", res.headers.get("cache-control"), "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400, stale-if-error=3600");
  check("Content-Range を返す", res.headers.get("content-range"), "0-0/24");
  check("content-encoding を返さない", res.headers.get("content-encoding"), null);
  check("set-cookie を返さない", res.headers.get("set-cookie"), null);
  check("noindex", res.headers.get("x-robots-tag"), "noindex");
  check("自分で拒んでいない", res.headers.get("x-sb-relay-reject"), null);
}
{
  const { res } = await call(tableHandler, "/race_series?select=*,venues(name)&__h=1");
  check("__h=1 は HEAD で送る", lastFetch.init.method, "HEAD");
  check("許可の表の埋め込みは通す", res.status, 200);
}

// 4. 失敗をデータなしにしない
nextUpstream = () => new Response("oops", { status: 503 });
{
  const { res } = await call(tableHandler, "/venues");
  check("Supabase の 5xx は 502", res.status, 502);
  check("5xx は no-store", res.headers.get("cache-control"), "no-store");
  check("5xx に拒んだ印は付けない", res.headers.get("x-sb-relay-reject"), null);
}
nextUpstream = () => {
  throw new Error("network down");
};
check("届かないは 502", (await call(tableHandler, "/venues")).res.status, 502);
nextUpstream = () => new Response('{"code":"42703"}', { status: 400, headers: { "content-type": "application/json" } });
{
  const { res } = await call(tableHandler, "/venues?nosuch=eq.1");
  check("PostgREST の 400 はそのまま", res.status, 400);
  check("PostgREST の 400 は no-store", res.headers.get("cache-control"), "no-store");
  check("PostgREST の 400 に印は付けない", res.headers.get("x-sb-relay-reject"), null);
}

// 5. TTL（JST 10/12 06:00 = UTC 10/11 21:00。UTC で比べると当日を過去にしてしまう）
const MORNING = Date.parse("2026-10-11T21:00:00Z");
const daily = (raceIdValues) =>
  relayCacheControl({ tier: "daily", raceIdValues }, '[{"x":1}]', MORNING).match(/s-maxage=(\d+)/)[1];
check("日次は 600", daily([]), "600");
check("JST の当日は過去にしない", daily(["eq.2026-10-12-01-01"]), "600");
check("JST の昨日は 3600", daily(["eq.2026-10-11-01-12"]), "3600");
check("2日以上前は 21600", daily(["in.(2026-10-01-01-01,2026-10-02-03-04)"]), "21600");
check("当日が混ざれば日次のまま", daily(["in.(2026-10-01-01-01,2026-10-12-03-04)"]), "600");
check(
  "0件は 15",
  relayCacheControl({ tier: "static", raceIdValues: [] }, " [] ", MORNING),
  "public, max-age=0, s-maxage=15, stale-while-revalidate=15, stale-if-error=3600",
);
check(
  "race_id の値を集める",
  decideRelay({
    method: "GET",
    url: new URL(`${ORIGIN}/venue_motor_stats?race_id=eq.2026-10-11-01-01`),
    kind: "table",
    name: "venue_motor_stats",
    segmentKey: "sbRelayTable",
  }).raceIdValues,
  ["eq.2026-10-11-01-01"],
);

if (failures.length > 0) {
  console.error(`verify-sb-relay: ${failures.length}/${checked} 件が期待と違う`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`verify-sb-relay: OK（${checked} 件）`);
