#!/usr/bin/env node
/**
 * verify-six-boat-no-entry.js - 6艇のコース別成績で、想定コースへの進入が0走の行の説明（期別成績なし／当地の出走なし／進入なし＋最多のコース）を、
 * 取得中・取得失敗・選手なしと混ぜずに作ることを守る。純関数 src/pure/sixBoatCourseStats.js（オーナー 2026-12-15「Aで進めて」）。
 */
import assert from "node:assert/strict";
import { buildSixBoatCourseRows, buildSixBoatLocalRows, oftenCourses } from "../../src/pure/sixBoatCourseStats.js";

// 最多のコース: 同数は全部、全部0は null
assert.deepEqual(oftenCourses([0, 58, 0, 14, 0, 0]), { courses: [2], n: 58, total: 72 });
assert.deepEqual(oftenCourses([20, 20, 0, 0, 0, 0]).courses, [1, 2]);
assert.equal(oftenCourses([0, 0, 0, 0, 0, 0]), null);

const players = [1, 2, 3, 4, 5, 6].map((n) => ({ number: n, racerId: 1000 + n }));
const period = {
  period_year: 2026, period_no: 2, calc_from: "2025-11-01", calc_to: "2026-04-30", starts: 100,
  c1_entries: 31, c1_p1: 10, c2_entries: 58, c2_p1: 10, c3_entries: 11, c3_p1: 1,
};
const rows = buildSixBoatCourseRows({
  players,
  periodRowsByRacer: { 1001: [period], 1002: [period], 1003: [period], 1004: [period], 1005: [period], 1006: [] },
  raceDate: "2026-12-15",
  baseline: null,
});
assert.equal(rows[0].noEntry, undefined, "進入がある行には付けない");
assert.deepEqual(rows[4].noEntry, { kind: "noEntry", course: 5, often: { courses: [2], n: 58, total: 100 } }, "5号艇の5コースは0走、最多は2コース");
assert.equal(rows[5].noEntry.kind, "noPeriods", "期別成績の行が無い選手は進入なしと言わない");

// 取得できていない（periodRowsByRacer に選手が無い）・選手が空席の行は説明を付けない
const missing = buildSixBoatCourseRows({ players, periodRowsByRacer: {}, raceDate: "2026-12-15", baseline: null });
assert.equal(missing[4].noEntry, undefined, "取得できていない選手の行は進入なしと言わない");
const vacant = buildSixBoatCourseRows({ players: players.slice(0, 5), periodRowsByRacer: { 1005: [period] }, raceDate: "2026-12-15", baseline: null });
assert.equal(vacant[5].noEntry, undefined, "選手のいない艇番は説明を付けない");

// 当地: 走が1つも無ければ当地の出走なし、他のコースに走があれば進入なし＋最多
const run = (course, o = {}) => ({
  date: "2026-10-01", venueCode: 5, raceGrade: "一般", boatNumber: course, actualCourse: course, rank1: course, ...o,
});
const now = new Date("2026-12-15T03:00:00Z");
const local = buildSixBoatLocalRows({
  players,
  scopedByRacer: { 1001: [], 1002: [run(2), run(2), run(1)], 1003: [run(2), run(2), run(1)], 1004: undefined, 1005: null },
  venueCode: 5, now, baseline: null,
});
assert.equal(local[0].noEntry.kind, "noLocalRuns", "当地の走が1つも無い");
assert.equal(local[1].noEntry, undefined, "当地の2コースに走があれば説明は付けない");
assert.deepEqual(local[2].noEntry, { kind: "noEntry", course: 3, often: { courses: [2], n: 2, total: 3 } }, "当地で3コースは0走、最多は2コース");
assert.equal(local[3].reliability, "loading", "取得中");
assert.equal(local[3].noEntry, undefined, "取得中の行は進入なしと言わない");
assert.equal(local[4].reliability, "error", "取得失敗");
assert.equal(local[4].noEntry, undefined, "取得失敗の行は進入なしと言わない");
console.log("OK: 進入0走の行は、期別成績なし・当地の出走なし・進入なしを取得中・失敗と混ぜずに説明する");

// 進入コースが取れていない走だけが当地にあるときは「当地の出走なし」と言わない
const unknownCourse = buildSixBoatLocalRows({
  players, scopedByRacer: { 1001: [run(1, { actualCourse: null })] }, venueCode: 5, now, baseline: null,
});
assert.equal(unknownCourse[0].noEntry, undefined, "進入コース不明の走だけなら説明を付けない");

// 3艇以上が期別成績なしなら取り込みの欠けを疑い、新人の文にしない
const allEmpty = buildSixBoatCourseRows({
  players, periodRowsByRacer: { 1001: [], 1002: [], 1003: [], 1004: [], 1005: [], 1006: [] }, raceDate: "2026-12-15", baseline: null,
});
assert.ok(allEmpty.every((r) => r.noEntry === undefined), "6艇とも期別成績なしは事実の文にしない");
console.log("OK: 進入コース不明・期別成績の全艇なしは断定しない");
