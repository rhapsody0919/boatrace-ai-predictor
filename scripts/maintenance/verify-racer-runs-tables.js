// 選手の走の行（getRacerScopedRaceStats、R-34 ST考察ほか）の元を get_racer_runs に替えても、古い6表の読みと同じ行になり、違いは決めた所（K に進入の無い艇の進入・発走前の波高・kb の同着と F の ST の揃え）だけであることを守る
//   - 同じ元の表から、古い読みの6表と、本体の組み立て関数（buildMainRaceFact・buildMainRunFacts）で作った get_racer_runs の行を作り、
//     どちらも buildRacerScopedRaceRows に通して比べる
//   - 場面: ふつう・出遅れで K の進入が無い走・自艇以外の欠場（ST の行なし）・F・1着の無いレース・展示の同タイム
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { tablesFromRacerRuns } from "../../src/pure/racerRunsTables.js";
import { buildRacerScopedRaceRows } from "../../src/services/racerScopedRaceRows.js";
import { buildMainRaceFact, buildMainRunFacts } from "../lib/raceFactsMain.js";

const RACER = 4001;
const D = "2026-11-20";
const ALL = [1, 2, 3, 4, 5, 6];
const id = (n) => `${D}-05-${String(n).padStart(2, "0")}`;
const st = (rid, b, v, over = {}) => ({
  race_id: rid, boat_number: b, start_timing: v, is_flying: false, is_late_start: false, finish_mark: String(b), entry_course: b, official_finish_code: null, ...over,
});
// [R, 選手の艇, K の進入（艇番順）, ST の行, 結果の1着（null は1着なし）, 展示タイム]
const SCENES = [
  [1, 1, ALL, ALL.map((b) => st(id(1), b, [0.12, 0.15, 0.1, 0.2, 0.22, 0.25][b - 1])), 1, [6.7, 6.75, 6.8, 6.72, 6.9, 6.85]],
  [2, 3, [1, 2, null, 3, 4, 5], ALL.map((b) => st(id(2), b, b === 3 ? 1.05 : 0.1 + b / 100, b === 3 ? { is_late_start: true, finish_mark: "6", entry_course: 6 } : { entry_course: b < 3 ? b : b - 1 })), 2, [6.7, 6.7, 6.8, 6.72, 6.9, 6.85]],
  [3, 2, [1, 2, 3, 4, null, 6], ALL.filter((b) => b !== 5).map((b) => st(id(3), b, 0.1 + b / 100)), 1, [6.7, 6.75, 6.8, 6.72, null, 6.85]],
  [4, 4, ALL, ALL.map((b) => st(id(4), b, b === 1 ? 0.01 : 0.1 + b / 100, b === 1 ? { is_flying: true, finish_mark: "F" } : {})), 4, [6.7, 6.75, 6.8, 6.72, 6.9, 6.85]],
  [5, 6, ALL, ALL.map((b) => st(id(5), b, 0.1 + b / 100)), null, [6.7, 6.75, 6.8, 6.72, 6.9, 6.85]],
];

const race = (n) => ({ race_id: id(n), race_date: D, venue_code: 5, race_number: n, start_time: "10:00:00", race_grade: n === 1 ? "G1" : "一般" });
const entriesOf = (n, mine) => ALL.map((b) => ({ race_id: id(n), boat_number: b, racer_id: b === mine ? RACER : 5000 + b, grade: "A1", f_count: b === mine ? 1 : 0 }));
const resultOf = (n, courses, rank1) => ({
  race_id: id(n), rank1, rank2: rank1 == null ? null : (rank1 % 6) + 1, rank3: null, rank4: null, rank5: null, rank6: null,
  race_status: null, is_cancelled: false, winning_technique: rank1 == null ? null : "逃げ", payout_win: rank1 == null ? null : 150,
  ...Object.fromEntries(courses.map((c, i) => [`actual_course_${i + 1}`, c])),
});
const conditionOf = (n) => ({ race_id: id(n), race_stage: "予選", race_title: "テスト杯", wave_height: 3, series_day: 2, is_final_day: false, weather: "晴", wind_speed: 2, weather_observed_at: `${D}T10:05:00+09:00` });
const exhibitionsOf = (n, times) => times.map((t, i) => ({ race_id: id(n), boat_number: i + 1, exhibition_time: t })).filter((x) => x.exhibition_time != null);

// 古い読み（fetchRacerScopedRaceTables と同じ6表）
const OLD = {
  entries: SCENES.map(([n, mine]) => ({ race_id: id(n), boat_number: mine, grade: "A1", f_count: 1 })),
  raceRows: SCENES.map(([n]) => race(n)).map(({ race_id, race_date, venue_code, race_grade }) => ({ race_id, race_date, venue_code, race_grade })),
  resultRows: SCENES.map(([n, , courses, , rank1]) => resultOf(n, courses, rank1)),
  startTimingRows: SCENES.flatMap(([, , , rows]) => rows.map(({ official_finish_code: _c, ...r }) => r)),
  exhibitionRows: SCENES.flatMap(([n, , , , , times]) => exhibitionsOf(n, times)),
  conditionRows: SCENES.map(([n]) => conditionOf(n)),
};

// get_racer_runs の行（213 の関数と同じ形: 選手の run_facts の列 ＋ race ＋ boats）
const DROP_RACE = ["race_id", "era", "race_date", "built_at", "rule_version"];
const RUNS = SCENES.map(([n, mine, courses, rows, rank1, times]) => {
  const entries = entriesOf(n, mine);
  const parts = { result: resultOf(n, courses, rank1), timings: rows, exhibitions: exhibitionsOf(n, times) };
  const fact = buildMainRaceFact({ race: race(n), conditions: conditionOf(n), entries, ...parts });
  const runs = buildMainRunFacts(race(n), entries, parts);
  const { rule_version: _v, ...me } = runs.find((r) => r.racer_id === RACER);
  return {
    ...me,
    race: Object.fromEntries(Object.entries(fact).filter(([k]) => !DROP_RACE.includes(k))),
    boats: runs.map((o) => ({
      boat_number: o.boat_number, racer_id: o.racer_id, course: o.course, start_timing: o.start_timing,
      is_flying: o.is_flying, finish_mark: o.finish_mark, finish_rank: o.finish_rank, exhibition_time: o.exhibition_time,
    })),
  };
});
const GRADE = new Map(OLD.raceRows.map((r) => [r.race_id, r.race_grade]));

test("get_racer_runs の行は古い6表と同じ走の行になり、違うのは K に進入の無い走の進入（と、それで決まる ST考察の値）だけ", () => {
  const oldRows = buildRacerScopedRaceRows(OLD);
  const newRows = buildRacerScopedRaceRows(tablesFromRacerRuns(RUNS, (run) => GRADE.get(run.race_id) ?? null));
  assert.equal(oldRows.length, 4, "1着の無いレースは両方で落ちる");
  assert.deepEqual(newRows.map((r) => r.raceId), oldRows.map((r) => r.raceId));
  for (const [i, o] of oldRows.entries()) {
    const n = newRows[i];
    if (o.raceId === id(2)) {
      assert.equal(o.actualCourse, null, "古い読みは K の進入が無い走を進入なしにする");
      assert.equal(n.actualCourse, 6, "facts は本番 ST の進入を使う");
      const { actualCourse: _a, innerMinSt: _b, ...restOld } = o;
      const { actualCourse: _c, innerMinSt: _d, ...restNew } = n;
      assert.deepEqual(restNew, restOld);
      assert.equal(n.innerMinSt, 0.1 + 1 / 100, "進入が分かると内の艇の最速 ST が付く");
    } else {
      assert.deepEqual(n, o, o.raceId);
    }
  }
});

test("場面が効いている（欠場・F・展示の順位・出遅れ）", () => {
  const rows = buildRacerScopedRaceRows(tablesFromRacerRuns(RUNS, (run) => GRADE.get(run.race_id) ?? null));
  const byRace = new Map(rows.map((r) => [r.raceId, r]));
  assert.equal(byRace.get(id(1)).raceGrade, "G1");
  assert.equal(byRace.get(id(1)).stRank, 2);
  assert.equal(byRace.get(id(2)).startTiming, null, "出遅れの ST は平均に入れない");
  assert.equal(byRace.get(id(2)).lateStartTiming, 1.05);
  assert.equal(byRace.get(id(4)).raceBestSt.toFixed(2), "0.12", "F の艇（0.01）は最速に入れない");
  assert.equal(byRace.get(id(1)).exhibitionRank, 1);
});

test("ST の行の無い艇（他艇の欠場）は、空の ST の行を作らない。進入・展示の無い艇は空のまま", () => {
  const t = tablesFromRacerRuns(RUNS, () => null);
  const r3 = t.resultRows.find((r) => r.race_id === id(3));
  assert.equal(r3.actual_course_5, null, "進入の無い艇は null（1 等で埋めない）");
  assert.equal(r3.actual_course_4, 4);
  assert.ok(!t.exhibitionRows.some((r) => r.race_id === id(3) && r.boat_number === 5), "展示タイムの無い艇は行を作らない");
  assert.equal(t.startTimingRows.find((r) => r.race_id === id(2) && r.boat_number === 3).entry_course, 6, "本番 ST の進入を写す");
  assert.ok(!t.startTimingRows.some((r) => r.race_id === id(3) && r.boat_number === 5));
  assert.equal(t.startTimingRows.filter((r) => r.race_id === id(3)).length, 5);
  assert.ok(t.startTimingRows.every((r) => r.boat_number === RUNS.find((x) => x.race_id === r.race_id).boat_number || r.is_late_start === null));
});

// 古い期間（kb）の走: 同着・F の ST の符号・気象の出所（窓口の本番の読み 2026-12-03 で見つかった差）
const KB_ID = "2024-06-01-05-07";
const kbRun = (mine, over = {}) => {
  // 1着の同着が 1号艇と3号艇。finish_order は艇番の順に詰めてある。4号艇は F（kb の ST は負）
  const ranks = { 1: 1, 3: 1, 2: 3, 5: 4, 6: 5, 4: null };
  const boats = ALL.map((b) => ({
    boat_number: b, racer_id: b === mine ? RACER : 5000 + b, course: b, start_timing: b === 4 ? -0.03 : 0.1 + b / 100,
    is_flying: b === 4, finish_mark: b === 4 ? "F" : String(ranks[b]), finish_rank: ranks[b], exhibition_time: null,
  }));
  return {
    race_id: KB_ID, race_date: "2024-06-01", boat_number: mine, racer_class: "A1", f_count: null, finish_rank: ranks[mine],
    is_late_start: false,
    race: { venue_code: 5, finish_order: [1, 3, 2, 5, 6], dead_heat: true, condition_source: "k_file", wave_height: 5, technique: "逃げ", payout_win: 200, ...over },
    boats,
  };
};

test("kb の1着の同着: 艇番の後ろの艇も勝ちに数える。同着でない艇・同着の無いレースは並びを変えない", () => {
  assert.deepEqual(tablesFromRacerRuns([kbRun(3)], () => null).resultRows[0].rank1, 3, "3号艇（同着の2艇目）を1着の位置へ");
  assert.deepEqual(tablesFromRacerRuns([kbRun(1)], () => null).resultRows[0].rank1, 1);
  const third = tablesFromRacerRuns([kbRun(2)], () => null).resultRows[0];
  assert.deepEqual([third.rank1, third.rank2, third.rank3], [1, 3, 2], "3着の艇は同着でないので動かさない");
  const noTie = tablesFromRacerRuns([kbRun(3, { dead_heat: false })], () => null).resultRows[0];
  assert.equal(noTie.rank1, 1, "dead_heat でなければ finish_order のまま");
  const rows = buildRacerScopedRaceRows(tablesFromRacerRuns([kbRun(3)], () => null));
  assert.equal(rows[0].rank1, rows[0].boatNumber, "整形の勝ちの判定（rank1 === 艇番）が通る");
});

test("kb の F の ST は負で入るので絶対値にそろえる。気象は K・結果の出所だけ波高を持つ", () => {
  const t = tablesFromRacerRuns([kbRun(4)], () => null);
  assert.equal(t.startTimingRows.find((r) => r.boat_number === 4).start_timing, 0.03);
  assert.equal(t.startTimingRows.find((r) => r.boat_number === 1).start_timing, 0.11, "F でない艇は変えない");
  assert.equal(t.conditionRows[0].wave_height, 5, "k_file は数える");
  assert.equal(tablesFromRacerRuns([kbRun(4, { condition_source: "race_result" })], () => null).conditionRows[0].wave_height, 5);
  assert.equal(tablesFromRacerRuns([kbRun(4, { condition_source: "before_race" })], () => null).conditionRows[0].wave_height, null, "発走前の値は条件の軸に数えない（ADR-0113 決定6）");
});
