/**
 * 守るもの: /ai-prediction「できないこと」の1着の見込みの文（limitWinVsOneText）が、値と食い違いうる固定の強さ（「少し上回る程度」等）を言わず、
 * 「最近の成績」の表へ案内する形で、制限の本体を案内より先に言うこと。あわせて、同じファイルの帯の表（backtestRows）の合計・割合と線の並びを確かめる。
 */
import assert from "node:assert/strict";
import { AI_PREDICTION_AVOID, AI_PREDICTION_LINES, backtestRows, limitWinVsOneText } from "../../src/pure/aiPredictionPage.js";

const text = limitWinVsOneText();
assert.ok(text.includes("1号艇を選び続けた場合"), "比べる相手を言う");
assert.ok(text.includes("「最近の成績」の表の「比べる相手」"), "値は表に任せる");
assert.ok(!/少し上回る|上回る程度|高精度/.test(text), "固定の強さを言わない");
assert.ok(text.indexOf("とは限りません") < text.indexOf("表"), "制限の本体を先に言い、案内を後ろに置く");
for (const w of AI_PREDICTION_AVOID) assert.ok(!text.includes(w), `避ける語 ${w}`);
// 引数で字を替えると文に出る（画面の見出しとそろえるため）
const custom = limitWinVsOneText({ section: "S", column: "C", rival: "R" });
assert.ok(custom.includes("「S」の表の「C」") && custom.includes("Rを大きく"), "節・列・比べる相手が文に出る");

// 帯の表: 艇ごとに3帯＋合計、合計は3帯の足し算、割合は件数の割合の四捨五入
const rows = backtestRows();
assert.equal(rows.length, 8);
for (const boat of [5, 6]) {
  const bands = rows.filter((r) => r.boat === boat && !r.total);
  const total = rows.find((r) => r.boat === boat && r.total);
  assert.equal(bands.length, 3);
  assert.equal(total.n, bands.reduce((a, r) => a + r.n, 0), `${boat}号艇の合計の件数`);
  assert.equal(total.hit, bands.reduce((a, r) => a + r.hit, 0), `${boat}号艇の合計の3着以内`);
  for (const r of [...bands, total]) assert.equal(r.rate, Math.round((r.hit / r.n) * 100), `${r.label} の割合`);
  const { line, edges } = AI_PREDICTION_LINES[boat];
  assert.ok(line < edges[0] && edges[0] < edges[1], `${boat}号艇の線と境目は増える並び`);
}
console.log("verify-ai-prediction-limits-text: OK");
