// 新人の伸びの集計（count-rookie-stats.mjs）が、初1着の Kaplan–Meier の中央値・選手の中の差・帯の合計を定義どおりに出すことを守る
import assert from "node:assert/strict";
import {
  kmMedian,
  kmCumulativeAt,
  bootstrapInterval,
  withinRacerChange,
  bandTotals,
  meanWithHalfWidth,
  seededRandom,
  MIN_RUNS_IN_BAND,
} from "../analysis/rookie-stats/count-rookie-stats.mjs";

// 初1着: まだ勝っていない人を落とすと中央値が短く出る。打ち切りとして含めると長くなる
const racers = [
  { total: 300, firstWin: 50 },
  { total: 300, firstWin: 100 },
  { total: 120, firstWin: null },
  { total: 300, firstWin: 200 },
  { total: 300, firstWin: null },
];
const wonOnly = racers.filter((r) => r.firstWin != null);
assert.equal(kmMedian(wonOnly), 100, "勝った人だけなら 50・100・200 の中央値 100");
assert.equal(kmMedian(racers), 200, "打ち切りを含めると、生存が 0.5 を割るのは 200 走目");
assert.equal(kmMedian([{ total: 80, firstWin: null }]), null, "誰も勝っていなければ中央値は出ない");
// 累積の割合は 1−生存: 100走目までに 1−(4/5)(3/4)=0.4、200走目までに 0.7
assert.ok(Math.abs(kmCumulativeAt(racers, 100) - 0.4) < 1e-9);
assert.ok(Math.abs(kmCumulativeAt(racers, 200) - 0.7) < 1e-9);
assert.equal(kmCumulativeAt(racers, 10), 0);

// 乱数は種で決まる（区間が再実行で同じ）
const a = seededRandom(7);
const b = seededRandom(7);
assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
const ci1 = bootstrapInterval(racers, kmMedian, { reps: 200, seed: 3 });
const ci2 = bootstrapInterval(racers, kmMedian, { reps: 200, seed: 3 });
assert.deepEqual(ci1, ci2);
assert.ok(ci1[0] <= ci1[1]);

// 選手の中の差: 両方の帯に MIN_RUNS_IN_BAND 走以上ある人だけを数える
const n = MIN_RUNS_IN_BAND;
const rows = [
  { racerId: "a", band: 1, runs: n, top3: 2, st: 0.21 },
  { racerId: "a", band: 3, runs: n, top3: 6, st: 0.18 },
  { racerId: "b", band: 1, runs: n, top3: 0, st: 0.2 },
  { racerId: "b", band: 3, runs: n, top3: 4, st: 0.19 },
  { racerId: "c", band: 1, runs: n - 1, top3: 0, st: 0.3 },
  { racerId: "c", band: 3, runs: n, top3: 40, st: 0.1 },
];
const w = withinRacerChange(rows, 1, 3);
assert.equal(w.racers, 2, "帯の走が足りない c は数えない");
assert.equal(w.fasterRacers, 2);
assert.ok(Math.abs(w.stDiff.mean - -0.02) < 1e-9, "ST の差は (−0.03 + −0.01)/2");
assert.ok(Math.abs(w.top3Diff.mean - 0.1) < 1e-9, "3連対率の差は (0.1 + 0.1)/2");
assert.throws(() => meanWithHalfWidth([1]), /2人以上/);

// 帯の合計: 走で重みを付けた平均 ST、人数は帯ごとに数える
const totals = bandTotals([
  { racerId: "a", band: 1, runs: 10, wins: 0, top3: 1, st: 0.2, stRuns: 10 },
  { racerId: "b", band: 1, runs: 30, wins: 1, top3: 3, st: 0.16, stRuns: 30 },
]);
assert.deepEqual(totals[0], { band: "1-50", racers: 2, runs: 40, wins: 1, top3: 4, avgSt: 0.17 });
assert.equal(totals[1].runs, 0);
assert.equal(totals[1].avgSt, null);

console.log("verify-rookie-stats: OK");
