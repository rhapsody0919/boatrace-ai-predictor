#!/usr/bin/env node
/**
 * 推移の図で選んだ1号艇（白）の太線に太い縁が付き、勝率の段の図では期の変わり目の縦にも縁が付くことを守る（ライトで白い太線が地に消えた、visual-designer 12/12）。DB 接続は不要。
 *
 * 部品の本文の字は読まず、scripts/lib/renderJsx.js で描いた DOM の縁（.trc-halo）の数と幅を見る。
 *   - 走ごとの線（TrendChartLines.jsx の Line）: 選んだ1号艇の縁は芯＋2.4、選んでいない1号艇・選んだ2号艇は芯＋1.4
 *   - 勝率の段（WinRateStepChart.jsx）: 選んだ1号艇は横と縦の2本に縁（芯 3＋2.4）、選んでいない2号艇は横だけ（細線 1.4＋1.4）
 * 縁の色（ライトは --text-secondary、ダークは gray-500）は TrendChart.css。目で見る確かめは PR の before/after。
 */
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { renderJsx } from "../lib/renderJsx.js";

const LINES = new URL("../../src/components/race/basic-info/TrendChartLines.jsx", import.meta.url).href;
const STEPS = new URL("../../src/components/race/basic-info/WinRateStepChart.jsx", import.meta.url).href;

const halos = (root) => [...root.querySelectorAll(".trc-halo")].map((e) => Number(e.getAttribute("stroke-width")));

// 1. 走ごとの線
const points = [{ value: 0.15 }, { value: 0.12 }, { value: 0.18 }];
const lineProps = (boat, selected) => ({
  points,
  boat,
  selected,
  x: (i) => 10 + i * 20,
  y: (v) => v * 100,
  scale: {},
});
const line = await renderJsx(fileURLToPath(LINES), lineProps(1, true), { exportName: "Line" });
assert.deepEqual(halos(line.container), [5.4], "選んだ1号艇の縁は芯 3＋2.4");
await line.rerender(lineProps(1, false));
assert.deepEqual(halos(line.container), [2.8], "選んでいない1号艇の縁は細線 1.4＋1.4（今までどおり）");
await line.rerender(lineProps(2, true));
assert.deepEqual(halos(line.container), [4.4], "選んだ2号艇の縁は芯 3＋1.4（今までどおり）");
await line.unmount();

// 2. 勝率の期ごとの段
const periods = [
  { calcFrom: "2024-11-01", calcTo: "2025-04-30" },
  { calcFrom: "2025-05-01", calcTo: "2025-10-31" },
  { calcFrom: "2025-11-01", calcTo: "2026-04-30" },
];
const s = (winRate) => ({ winRate, starts: 100 });
const stepsByBoat = new Map([
  [1, [s(6.1), s(6.8), s(7.0)]],
  [2, [s(5.1), s(5.3), s(5.0)]],
  [3, [s(4.2), s(5.3), s(5.9)]],
]);
const steps = await renderJsx(fileURLToPath(STEPS), { stepsByBoat, periods, selected: 1 });
const group = (b) => steps.container.querySelector(`g.trc-line-${b}`);
assert.deepEqual(halos(group(1)), [5.4, 5.4], "選んだ1号艇は横と縦の2本に太い縁");
const rise = group(1).querySelector(".trc-rise")?.getAttribute("d");
assert.ok(
  [...group(1).querySelectorAll(".trc-halo")].some((e) => e.getAttribute("d") === rise),
  "縦の縁は縦の線と同じ道",
);
assert.ok(
  [...group(1).querySelectorAll("path")].every((e) => e.getAttribute("stroke-linecap") === "square"),
  "選んだ1号艇の縁と線は端が四角（外側の角で欠けない）",
);
assert.deepEqual(halos(group(2)), [2.8], "選んでいない2号艇は横だけに細い縁");
assert.deepEqual(halos(group(3)), [], "3号艇に縁は無い");
await steps.unmount();

console.log("verify-trend-line1-halo: OK");
