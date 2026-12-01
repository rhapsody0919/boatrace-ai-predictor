// モーター調子の1着率の通算（BOA-1743）: 各日の値は、その日を含む節より前の節までの通算。分母は counted の走だけ
import assert from "node:assert/strict";
import { firstRateByDate } from "../../src/pure/motorChartView.js";

const run = (rank, counted = true) => ({ rank, counted });
const meets = [
  // 並びは問わない（使用履歴は新しい順で来る）
  { firstDate: "2026-11-10", lastDate: "2026-11-12", races: [run(2), run(1)] },
  { firstDate: "2026-11-01", lastDate: "2026-11-03", races: [run(1), run(3), run(null), run(null, false)] },
];

const [before, first, mid, afterAll] = firstRateByDate(meets, ["2026-11-02", "2026-11-10", "2026-11-11", "2026-11-20"]).map((r) => r.rate);
// 走数も返す（吹き出しに添える）。2つ目の節の初日は最初の節の数えた3走
assert.equal(firstRateByDate(meets, ["2026-11-10"])[0].runs, 3);
// 最初の節の中の日は、前の節が無いので null（公式の累計もまだ付かない）
assert.equal(before, null);
// 2つ目の節の初日と途中の日は、最初の節までの通算。欠場（counted=false）は数えず、失格（着なし）は数える → 1/3
assert.ok(Math.abs(first - 100 / 3) < 1e-9);
assert.equal(mid, first);
// 節の外の日は、その日より前に終わった節の全部 → 2/5
assert.ok(Math.abs(afterAll - 40) < 1e-9);
// 使用履歴が無ければ全部 null
assert.deepEqual(firstRateByDate([], ["2026-11-10"]), [{ rate: null, runs: 0 }]);
console.log("verify-motor-first-rate-trend: OK");
