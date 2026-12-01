#!/usr/bin/env node
/**
 * 期の段（periodColumns）が、期ごとにその期の成績で決まった級を古い順に返し、選手の期別成績の取得の列（PERIOD_STATS_COLUMNS）が級を含むこと。
 * DB 接続は不要（純関数に作った行を渡す）。
 *
 * 守ること:
 *   - 各期の grade は、その期の行の grade（記録の無い期・級の空の行は null）
 *   - 並びは古い順で、勝率と同じ期に級が付く（ずれない）
 *   - 直前の期を取り込む前（latestImported が false）はその期を外し、級も4期分
 *   - getRacerPeriodStats が select に使う列（PERIOD_STATS_COLUMNS）に grade と、periodColumns が読む列がある
 */
import assert from "node:assert/strict";
import {
  periodColumns,
  PERIOD_STATS_COLUMNS,
} from "../../src/pure/racerWinRateSteps.js";

// 2026-09-24 のレースの直前に終わった期は 2026年2期（2025-11〜2026-04）。そこから古い方へ5期
const row = (period_year, period_no, win_rate, grade) => ({
  racer_id: 4444,
  period_year,
  period_no,
  win_rate,
  starts: 60,
  grade,
});
const rows = [
  row(2026, 2, 7.2, "A1"),
  row(2026, 1, 6.6, "A2"),
  row(2025, 2, 6.1, "A2"),
  // 2025年1期は記録なし（休み）
  row(2024, 2, 5.2, null),
  { ...row(2026, 2, 5.0, "B1"), racer_id: 5555 },
];

const cols = periodColumns({ rows, latestImported: true }, 4444, "2026-09-24");
assert.deepEqual(
  cols.map((c) => c.calcFrom),
  ["2023-11-01", "2024-05-01", "2024-11-01", "2025-05-01", "2025-11-01"],
  "古い順の5期",
);
assert.deepEqual(
  cols.map((c) => c.grade),
  [null, null, "A2", "A2", "A1"],
  "級は同じ期の行の値、記録の無い期と級の空の行は null",
);
assert.deepEqual(
  cols.map((c) => c.winRate),
  [5.2, null, 6.1, 6.6, 7.2],
  "勝率と級が同じ期に付く",
);

const notYet = periodColumns(
  { rows, latestImported: false },
  4444,
  "2026-09-24",
);
assert.equal(notYet.length, 4, "前期を取り込む前は4期");
assert.equal(notYet.at(-1).grade, "A2", "最後は前々期の級");

for (const col of [
  "racer_id",
  "period_year",
  "period_no",
  "win_rate",
  "top2_rate",
  "avg_st",
  "starts",
  "finals",
  "wins",
  "grade",
])
  assert.ok(PERIOD_STATS_COLUMNS.includes(col), `取得の列に ${col} がある`);

console.log("OK: 期の段の級（5期・取り込み前の4期・取得の列）");
