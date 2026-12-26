#!/usr/bin/env node
/**
 * verify-course-kimarite.js - コース別の決まり手の表が、実際の進入で数え、1コースは「されて負けた」・2〜6コースは「決めて勝った」回数にし、30走未満と全国の値が無いマスに色を付けず、欠場と展示の進入で列を並べ替えることを守る。
 */
import assert from "node:assert/strict";
import {
  buildCourseKimarite,
  countCourse,
  judgeCell,
  nationalRate,
  orderByCourse,
  periodRecords,
} from "../../src/pure/courseKimarite.js";

const run = (o) => ({
  date: "2026-10-01",
  venueCode: 5,
  raceGrade: "ippan",
  boatNumber: 1,
  actualCourse: 1,
  rank1: 1,
  winningTechnique: "逃げ",
  ...o,
});

// 1コース: 逃げ1、まくられ・差され・まくり差されは負けた走だけ。抜きの1着は逃げに入れない
assert.deepEqual(
  countCourse(
    [
      run({}),
      run({ winningTechnique: "抜き" }),
      run({ rank1: 3, winningTechnique: "まくり" }),
      run({ rank1: 2, winningTechnique: "差し" }),
      run({ rank1: 4, winningTechnique: "まくり差し" }),
      run({ actualCourse: 2 }),
      run({ actualCourse: null }),
    ],
    1,
  ),
  { n: 5, win: 1, sashi: 1, makuri: 1, makurizashi: 1 },
);
// 2〜6コース: 自分が勝った走だけ。前付けで艇番1のまま3コースも実際の進入で数える
assert.deepEqual(
  countCourse(
    [
      run({ actualCourse: 3, winningTechnique: "まくり" }),
      run({ actualCourse: 3, winningTechnique: "抜き" }),
      run({ actualCourse: 3, rank1: 2, winningTechnique: "差し" }),
    ],
    3,
  ),
  { n: 3, win: 2, sashi: 0, makuri: 1, makurizashi: 0 },
);

// 期間はレースの日より前だけ。今期は 11/1 から、前期は 5/1〜10/31
const dated = ["2026-04-30", "2026-05-01", "2026-10-31", "2026-11-01", "2026-12-26"].map((date) => run({ date }));
const dates = (period) => periodRecords(dated, { period, raceDate: "2026-12-26" }).map((r) => r.date);
assert.deepEqual(dates("current"), ["2026-04-30", "2026-05-01", "2026-10-31", "2026-11-01"]);
assert.deepEqual(dates("term"), ["2026-11-01"]);
assert.deepEqual(dates("prevTerm"), ["2026-05-01", "2026-10-31"]);

// 色: 30走以上で差が大きい所だけ。29走・全国の値なしは付けない
assert.deepEqual(judgeCell({ k: 24, n: 40, baseline: 13 }), {
  n: 40, k: 24, pct: 60, base: 13, dir: "high", diff: 47, muted: false,
});
assert.equal(judgeCell({ k: 4, n: 40, baseline: 53 }).dir, "low");
assert.equal(judgeCell({ k: 29, n: 29, baseline: 13 }).dir, null);
assert.equal(judgeCell({ k: 29, n: 29, baseline: 13 }).muted, true);
assert.equal(judgeCell({ k: 24, n: 40, baseline: null }).dir, null);
assert.equal(judgeCell({ k: 0, n: 0, baseline: 13 }).pct, null);
// 1.96 なら超えるが 2.58 は超えない差には付けない
assert.equal(judgeCell({ k: 29, n: 100, baseline: 20 }).dir, null);

assert.equal(nationalRate(null, 1, "win"), null);
assert.equal(nationalRate({ races: 200, courses: { 2: { sashi: 17 } } }, 2, "sashi"), 8.5);

const players = [1, 2, 3, 4, 5, 6].map((n) => ({ number: n, racerId: 100 + n }));
const shape = (rows) => orderByCourse(players, rows).columns.map((c) => `${c.player.number}:${c.course}`);
const exhibit = (courses) => courses.map((c, i) => ({ boat_number: i + 1, exhibition_course: c }));
assert.deepEqual(shape(null), ["1:1", "2:2", "3:3", "4:4", "5:5", "6:6"]);
assert.deepEqual(shape(exhibit([2, 3, 4, 5, 6, 1])), ["6:1", "1:2", "2:3", "3:4", "4:5", "5:6"]);
// 展示が一部の艇だけなら枠なりのまま
assert.deepEqual(shape(exhibit([2, null, null, null, null, 1])), ["1:1", "2:2", "3:3", "4:4", "5:5", "6:6"]);
// 欠場は右端に置き、残りを詰める
assert.deepEqual(shape([{ boat_number: 1, is_absent: true }]), ["2:1", "3:2", "4:3", "5:4", "6:5", "1:null"]);

// 取得中・取得失敗・欠場を「0走」にしない
const built = buildCourseKimarite({
  players,
  recordsByRacer: { 101: [run({})], 102: null },
  maintenanceRows: [{ boat_number: 6, is_absent: true }],
  period: "current",
  raceDate: "2026-12-26",
  national: null,
});
assert.deepEqual(built.columns.map((c) => c.state), ["ok", "error", "loading", "loading", "loading", "absent"]);
assert.equal(built.columns[0].cells.win.pct, 100);
assert.equal(built.columns[0].cells.win.base, null);

console.log("OK verify-course-kimarite");
