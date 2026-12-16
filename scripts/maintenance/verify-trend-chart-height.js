// 守るもの: /my の推移の図（fit）の高さ（得点率の図 trendChartHeight・モーターの図 wideChartHeight）。650px までは今までどおり幅×0.4（170〜260）で、広い部品では伸びて 360 で止まり、幅に対して単調に増える（既存の見え方を変えず、全幅で横長に潰れない）
import { trendChartHeight, wideChartHeight } from "../../src/pure/trendChartHeight.js";

const cases = [
  [[300, 170], 170], [[430, 170], 172], [[560, 170], 224], [[650, 170], 260],
  [[692, 170], 260 + Math.round(42 * 0.15)], [[1000, 170], 260 + Math.round(350 * 0.15)], [[1344, 170], 360], [[3000, 170], 360],
];
let bad = 0;
for (const [args, want] of cases) {
  const got = trendChartHeight(...args);
  if (got !== want) { console.error(`NG: trendChartHeight(${args}) = ${got}（期待 ${want}）`); bad += 1; }
}
let prev = 0;
for (let w = 200; w <= 2000; w += 10) {
  const h = trendChartHeight(w, 170);
  if (h < prev) { console.error(`NG: 幅 ${w} で高さが減った（${prev} → ${h}）`); bad += 1; }
  prev = h;
}
const wide = [[[300, 200], 200], [[650, 200], 200], [[692, 200], 206], [[1000, 200], 253], [[1344, 200], 304], [[3000, 200], 360]];
for (const [args, want] of wide) {
  const got = wideChartHeight(...args);
  if (got !== want) { console.error(`NG: wideChartHeight(${args}) = ${got}（期待 ${want}）`); bad += 1; }
}
if (bad) process.exit(1);
console.log("verify-trend-chart-height: OK");
