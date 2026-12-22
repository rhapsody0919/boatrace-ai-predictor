#!/usr/bin/env node
/**
 * middleware の head の差し込み（api/_lib/pageHeadMiddleware.js）に足した「任意の本文の取得（bodyFetch）」が、head と外枠の成否に影響しないこと。
 *
 * 本文を足すと、本文の時間切れで今出ている head まで落ちる（fetchBoth が head と外枠を一括で待つため。配り方の審査 2026-12-22 P1-1）のを防ぐ作り直し。
 * 取得の関数は差し替えて渡す（ネットに出ない）。src/ の本文は読まず、import して呼ぶ。
 * 1. bodyFetch が無い（既定）なら、今と同じ: 差し込みの結果も、ログの項目も増えない
 * 2. bodyFetch が取れた・取れなかった（null）・投げた・同期に投げた・遅くて時間切れ、のどれでも head は差し込まれ（injected）、
 *    本文の結果（body: body_ok・body_none・body_error・body_timeout）と ms がログに出る
 * 3. 本文が遅くても、全体は上限（timeoutMs）を越えて待たない。head と外枠が落ちる時（外枠が200でない）は、本文が取れていても素通り
 */
import assert from "node:assert/strict";
import { respondWithPageHead } from "../../api/_lib/pageHeadMiddleware.js";

const SHELL = [
  "<!doctype html>",
  '<html lang="ja">',
  "<head>",
  '<meta charset="UTF-8" />',
  "<title>ボートレースのデータ分析とAI予想が無料｜競艇 龍神レーダー</title>",
  "</head>",
  '<body><div id="root"></div></body>',
  "</html>",
].join("\n");
const PATH = "/races/2026-10-11/1";
const ON = { PAGE_HEAD_KINDS: "pastVenue" };

async function run({ bodyFetch, bodyTimeoutMs, timeoutMs = 1000, shellStatus = 200 } = {}) {
  const logs = [];
  const started = Date.now();
  const res = await respondWithPageHead(new Request(`https://www.boat-ai.jp${PATH}`, { headers: { "user-agent": "Mozilla/5.0" } }), {
    env: ON,
    fetchImpl: async () => new Response(SHELL, { status: shellStatus }),
    timeoutMs,
    bodyFetch,
    bodyTimeoutMs,
    log: (line) => logs.push(JSON.parse(line)),
  });
  return { res, logs, elapsed: Date.now() - started };
}
const never = () => new Promise(() => undefined);
const later = (ms, value) => () => new Promise((resolve) => setTimeout(() => resolve(value), ms));

// 1. 既定（bodyFetch 無し）
{
  const { res, logs } = await run();
  assert.equal(res?.status, 200);
  assert.equal(logs.at(-1).outcome, "injected");
  assert.ok(!("body" in logs.at(-1)) && !("body_ms" in logs.at(-1)), "既定ではログに本文の項目を足さない");
}

// 2. 本文の結果がどうでも head は差し込まれる
for (const [name, bodyFetch, outcome, bodyTimeoutMs] of [
  ["取れた", async () => "<p>本文</p>", "body_ok", undefined],
  ["取れなかった（null）", async () => null, "body_none", undefined],
  ["投げた", async () => { throw new Error("材料が読めない"); }, "body_error", undefined],
  ["同期に投げた", () => { throw new Error("同期の失敗"); }, "body_error", undefined],
  ["遅くて時間切れ", never, "body_timeout", 50],
]) {
  const { res, logs } = await run({ bodyFetch, bodyTimeoutMs });
  assert.equal(res?.status, 200, `${name}: head は差し込まれる`);
  const html = await res.text();
  assert.ok(html.includes('rel="canonical"'), `${name}: canonical が入る`);
  const last = logs.at(-1);
  assert.equal(last.outcome, "injected", name);
  assert.equal(last.body, outcome, name);
  assert.equal(typeof last.body_ms, "number", name);
}

// 3. 本文が遅くても上限を越えて待たない。外枠が落ちるときは本文が取れていても素通り
{
  const { res, elapsed } = await run({ bodyFetch: later(5000, "<p>遅い</p>"), timeoutMs: 400 });
  assert.equal(res?.status, 200);
  assert.ok(elapsed < 1500, `本文の待ちは上限（400ms）の内: ${elapsed}ms`);
}
{
  const { res, logs } = await run({ bodyFetch: async () => "<p>本文</p>", shellStatus: 500 });
  assert.equal(res, undefined, "外枠が200でなければ素通り");
  assert.equal(logs.at(-1).outcome, "shell_status");
}

console.log("verify-page-head-optional-body: OK");
