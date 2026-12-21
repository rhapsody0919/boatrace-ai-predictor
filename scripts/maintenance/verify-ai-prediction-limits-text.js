/**
 * 守るもの: /ai-prediction「できないこと」の1着の見込みの文が、値と食い違いうる固定の強さ（「少し上回る程度」等）を言わず、
 * 「最近の成績」の表へ案内する形であること。
 */
import assert from "node:assert/strict";
import { LIMIT_WIN_VS_ONE_TEXT, AI_PREDICTION_AVOID } from "../../src/pure/aiPredictionPage.js";

assert.ok(LIMIT_WIN_VS_ONE_TEXT.includes("1号艇を選び続けた場合"), "比べる相手を言う");
assert.ok(LIMIT_WIN_VS_ONE_TEXT.includes("「最近の成績」の表"), "値は表に任せる");
assert.ok(LIMIT_WIN_VS_ONE_TEXT.indexOf("とは限りません") < LIMIT_WIN_VS_ONE_TEXT.indexOf("表"), "制限の本体を先に言い、案内を後ろに置く");
assert.ok(!/少し上回る|上回る程度|高精度/.test(LIMIT_WIN_VS_ONE_TEXT), "固定の強さを言わない");
for (const w of AI_PREDICTION_AVOID) assert.ok(!LIMIT_WIN_VS_ONE_TEXT.includes(w), `避ける語 ${w}`);
console.log("verify-ai-prediction-limits-text: OK");
