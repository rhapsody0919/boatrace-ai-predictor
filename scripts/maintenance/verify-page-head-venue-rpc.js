#!/usr/bin/env node
/**
 * 会場の head の関数（api/_lib/pageHeadApi.js）が本日のレースを origin の /api/races/today でなく、同じ RPC get_today_races を anon キーで直に呼んで取ること。
 *
 * 2026-11-30 の本番のログで、会場の head の 1000ms の時間切れは、ほぼ「その配備・その地域・その会場で初めての要求」が
 * races/today の CDN の MISS（244〜740ms）を待って起きていた。関数（syd1）から DB（同じ地域）へ直に取り、中継を外す。
 * 1. todayRacesRpcRequest は {URL}/rest/v1/rpc/get_today_races に POST し、anon キーを apikey と Bearer に入れる。合言葉・origin は使わない
 * 2. createTodayRacesSource に request として渡すと、origin を取らず、RPC の応答の形を確かめて返す
 * 3. URL か anon キーが無いと、その要求は「材料が取れない」で失敗する（head は 503、middleware は素通り）
 * 4. 会場の head の関数（既定の deps）は RPC を anon キーで呼び、/api/races/today も service role の鍵も使わない
 */
import assert from "node:assert/strict";
import { createTodayRacesSource, MaterialFetchError } from "../../api/_lib/botPage.js";
import { createVenueHeadHandler, todayRacesRpcRequest } from "../../api/_lib/pageHeadApi.js";

const TODAY = {
  success: true,
  scrapedAt: "2026-10-08T01:00:00.000Z",
  data: [{
    place_cd: 2, place_name: "戸田", races: [{
      raceNo: 1, startTime: "11:00", date: "2026-10-08", placeCd: 2, raceGrade: "ippan", cancellationStatus: null,
      seriesDay: 3, isFinalDay: false, raceTitle: "一般戦", raceStage: "予選",
    }],
  }],
};
const ENV = { SUPABASE_URL: "https://example.supabase.co/", SUPABASE_ANON_KEY: "anon-test" };

let failures = 0;
const check = async (name, fn) => {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name}\n     ${error.message}`);
  }
};

const recordingFetch = (calls) => async (url, init) => {
  calls.push({ url: String(url), init });
  return new Response(JSON.stringify(TODAY), { status: 200, headers: { "content-type": "application/json" } });
};

await check("1. RPC に anon キーで POST し、合言葉・origin を使わない", async () => {
  const calls = [];
  const signal = AbortSignal.timeout(1000);
  await todayRacesRpcRequest(ENV)("https://www.boat-ai.jp", { fetchImpl: recordingFetch(calls), signal });
  assert.equal(calls.length, 1);
  const [{ url, init }] = calls;
  assert.equal(url, "https://example.supabase.co/rest/v1/rpc/get_today_races");
  assert.equal(init.method, "POST");
  assert.equal(init.body, "{}");
  assert.equal(init.headers.apikey, "anon-test");
  assert.equal(init.headers.Authorization, "Bearer anon-test");
  assert.equal(init.signal, signal);
  const names = Object.keys(init.headers).map((k) => k.toLowerCase());
  assert.ok(!names.some((k) => k.startsWith("x-")), `内部の合言葉のヘッダーを付けた: ${names}`);
});

await check("2. source に渡すと origin を取らず、RPC の応答を返す", async () => {
  const calls = [];
  const source = createTodayRacesSource({ fetchImpl: recordingFetch(calls), request: todayRacesRpcRequest(ENV) });
  const json = await source("https://www.boat-ai.jp");
  assert.deepEqual(json, TODAY);
  assert.ok(calls.every((c) => !c.url.includes("/api/races/today")), calls.map((c) => c.url).join(", "));
});

await check("3. URL か anon キーが無いと材料が取れない", async () => {
  for (const env of [{ SUPABASE_URL: ENV.SUPABASE_URL }, { SUPABASE_ANON_KEY: "anon-test" }]) {
    const calls = [];
    const source = createTodayRacesSource({ fetchImpl: recordingFetch(calls), request: todayRacesRpcRequest(env) });
    await assert.rejects(source("https://www.boat-ai.jp"), MaterialFetchError);
    assert.equal(calls.length, 0);
  }
});

await check("4. 会場の head の関数（既定の deps）は RPC を anon キーで呼び、races/today も service role も使わない", async () => {
  const saved = { fetch: globalThis.fetch, env: { ...process.env } };
  const calls = [];
  Object.assign(process.env, {
    VITE_SUPABASE_URL: "https://example.supabase.co",
    VITE_SUPABASE_ANON_KEY: "anon-test",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
  });
  globalThis.fetch = recordingFetch(calls);
  try {
    const res = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
    await createVenueHeadHandler({ log: () => {} })(
      { method: "GET", url: "/api/page-head/v1/venue/2", headers: { host: "www.boat-ai.jp" } },
      res,
    );
    assert.equal(res.statusCode, 200, String(res.body));
    assert.deepEqual(calls.map((c) => c.url), ["https://example.supabase.co/rest/v1/rpc/get_today_races"]);
    const sent = JSON.stringify(calls[0].init.headers);
    assert.ok(sent.includes("anon-test"), sent);
    assert.ok(!sent.includes("service-role-test"), "service role の鍵を送った");
  } finally {
    globalThis.fetch = saved.fetch;
    for (const k of Object.keys(process.env)) if (!(k in saved.env)) delete process.env[k];
    Object.assign(process.env, saved.env);
  }
});

if (failures > 0) {
  console.error(`\n${failures} 件の失敗`);
  process.exit(1);
}
console.log("\n会場の head の材料の直の RPC: 全て通った");
