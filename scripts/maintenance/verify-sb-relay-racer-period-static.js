#!/usr/bin/env node
/**
 * 中継（api/_lib/sbRelay.js）が racer_period_stats を不変の区分（s-maxage 3600・swr 1日）で CDN に置き、期の取り込みの前の0件は 15 秒にとどめることを守る。
 *
 * racer_period_stats は期の取り込み（fan、年2回。scripts/lib/fanPeriodJob.js）でしか書かれない。画面の取得（getRacerPeriodStats 等）は
 * URL が選手の組ごとに分かれ、日次の 600 秒では同じ URL が二度来る前に切れていた（2026-12-20 の観測で MISS が HIT の約6倍）。
 * 取り込みの前の「その期の行が有るか」（0件）は短いままにし、取り込みを画面へ早く出す。
 * 関数の handler を偽の fetch で呼び、応答の Cache-Control で見る（verify-sb-relay.js と同じ形）。
 */
import assert from "node:assert/strict";

process.env.TZ = "UTC";
process.env.VITE_SUPABASE_URL = "https://example.supabase.test";
process.env.VITE_SUPABASE_ANON_KEY = "anon-test-key";

// 表の入口（api/sb/rest/v1/[sbRelayTable].js）と同じ組み立てを本体から直に作る
const { createRelayHandler } = await import("../../api/_lib/sbRelay.js");
const tableHandler = createRelayHandler("table", "sbRelayTable");

let upstreamBody = "[]";
globalThis.fetch = async () =>
  new Response(upstreamBody, { status: 200, headers: { "content-type": "application/json; charset=utf-8" } });

async function cacheControl(path) {
  const res = await tableHandler(new Request(`https://www.boat-ai.jp/api/sb/rest/v1${path}`));
  assert.equal(res.status, 200, `${path} は中継する`);
  return res.headers.get("cache-control");
}

// 6人の5期（getRacerPeriodStats の形）
upstreamBody = '[{"racer_id":4444,"period_year":2026,"period_no":1,"win_rate":6.5}]';
assert.equal(
  await cacheControl("/racer_period_stats?select=racer_id,period_year,period_no,win_rate&period_year=in.(2024,2025,2026)&racer_id=in.(4444,4445)"),
  "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400, stale-if-error=3600",
);
console.log("ok - racer_period_stats の行は不変の区分（3600・swr 86400）");

// 期を取り込んだかの1行（取り込みの前は0件）は 15 秒
upstreamBody = "[]";
assert.equal(
  await cacheControl("/racer_period_stats?select=racer_id&period_year=eq.2026&period_no=eq.1&limit=1"),
  "public, max-age=0, s-maxage=15, stale-while-revalidate=15, stale-if-error=3600",
);
console.log("ok - 取り込みの前の0件は 15 秒");

// 日次の表は 600 のまま（区分を一括で上げていない）
upstreamBody = '[{"x":1}]';
assert.match(await cacheControl("/venue_motor_stats?select=*&venue_code=eq.4"), /s-maxage=600,/);
console.log("ok - 日次の表（venue_motor_stats）は 600 のまま");
