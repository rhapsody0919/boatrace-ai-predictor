// facts の書き手（版5）が race_facts の official_grade（223）と refund_boats（222）を db-draft race-facts-refund-boats どおりに入れることを守る
// - main の official_grade: split の補正 → races.race_grade。race_series・class_code で埋めない。whole の補正（勝率の点の G1）は当てない
// - kb の official_grade: split の補正 → その日の格（kb_archive_venue_days.race_grade）
// - refund_boats: main は race_results.refund_boats の写し（{}・{3}・{2,5}・NULL）、kb は NULL
// - 流れ（runRaceFactsMainJob・runKbFacts）は loadOverrides・overrides の officialGrades を書く行まで通す
// 外部接続なし（読み書きは偽の関数）
import assert from "node:assert/strict";
import { buildMainWindowRows, runRaceFactsMainJob } from "../lib/raceFactsMainJob.js";
import { buildWindowRows, overrideMapsOf, runKbFacts } from "../lib/raceFactsKbJob.js";
import { RACE_FACTS_RULE_VERSION } from "../lib/raceFactsKb.js";

assert.equal(RACE_FACTS_RULE_VERSION, 5, "列を足したので版を上げる");

// main: 4レース（QC の組・バトルトーナメント・補正なし・races が NULL）
const mainRace = (n, grade) => ({
  race_id: `2026-11-26-07-${String(n).padStart(2, "0")}`, race_date: "2026-11-26", venue_code: 7, race_number: n, start_time: "10:00:00", race_grade: grade,
});
const RACES = [mainRace(1, "G1"), mainRace(2, "ippan"), mainRace(3, "G1"), mainRace(4, null)];
const refunds = [[], [3], [2, 5], undefined];
const MAIN_WINDOW = {
  races: RACES,
  entries: [],
  results: RACES.map((r, i) => ({ race_id: r.race_id, rank1: 1, rank2: 2, rank3: 3, ...(refunds[i] === undefined ? {} : { refund_boats: refunds[i] }) })),
  timings: [],
  exhibitions: [],
  conditions: [],
  seriesOf: () => ({ grade: "G3", class_code: "Lady" }),
};
// QC の予選側（split）は G3、バトルトーナメント（whole）は勝率の点だけ G1
const OVERRIDES = { raceIds: [RACES[0].race_id, RACES[1].race_id], grades: ["G3", "G1"], seriesKinds: ["g3", null], officialGrades: ["G3", null] };
const maps = overrideMapsOf(OVERRIDES);
const mainRows = buildMainWindowRows(MAIN_WINDOW, maps.grades, maps.kinds, new Map(), maps.official).raceRows;
assert.deepEqual(mainRows.map((r) => [r.race_grade, r.official_grade]), [
  ["G3", "G3"],
  ["G1", "ippan"],
  ["G1", "G1"],
  ["G3", null],
], "split は補正、whole は races のまま、補正なしは races、races が NULL なら NULL（節で埋めない）");
assert.deepEqual(mainRows.map((r) => r.refund_boats), [[], [3], [2, 5], null], "race_results の写し");
assert.equal(buildMainWindowRows(MAIN_WINDOW, maps.grades).raceRows[0].official_grade, "G1", "公式の補正を渡さなければ races");

const mainWrites = [];
await runRaceFactsMainJob({
  today: "2026-11-27", hourJst: 12, cursor: null,
  loadOverrides: async () => OVERRIDES,
  fetchWindow: async () => MAIN_WINDOW,
  fetchExistingKeys: async () => ({ race: [], run: [] }),
  writeWindow: async (plan) => { mainWrites.push(plan); return { written: 0 }; },
  log: () => {},
});
assert.deepEqual(mainWrites[0].raceRows.map((r) => r.official_grade), ["G3", "ippan", "G1", null], "main の流れが公式の補正を通す");

// kb: その日の格 G1、QC の予選側（split）は G3、11R は whole の補正（勝率の点だけ G2）
const kbRace = (n) => ({
  race_id: `2024-12-30-07-${String(n).padStart(2, "0")}`, race_date: "2024-12-30", venue_code: 7, race_number: n,
  venue_day_id: "2024-12-30-07", stage: "予選", has_result: true,
});
const KB_WINDOW = {
  races: [kbRace(1), kbRace(11)],
  boats: [],
  venueDays: [{ venue_day_id: "2024-12-30-07", race_grade: "G1", title: "QC" }],
};
const KB_OVERRIDES = { raceIds: [kbRace(1).race_id, kbRace(11).race_id], grades: ["G3", "G2"], seriesKinds: ["g3", null], officialGrades: ["G3", null] };
const kbMaps = overrideMapsOf(KB_OVERRIDES);
const kbRows = buildWindowRows(KB_WINDOW, kbMaps.grades, kbMaps.kinds, new Map(), kbMaps.official).raceRows;
assert.deepEqual(kbRows.map((r) => [r.race_grade, r.official_grade, r.refund_boats]), [["G3", "G3", null], ["G2", "G1", null]], "kb は split の補正 → その日の格、返還艇は NULL");
assert.equal(buildWindowRows({ ...KB_WINDOW, venueDays: [] }, new Map()).raceRows[1].official_grade, null, "その日が無ければ NULL");

const kbWrites = [];
await runKbFacts({
  ranges: [{ from: "2024-12-16", to: "2025-01-01" }],
  overrides: KB_OVERRIDES,
  fetchWindow: async () => KB_WINDOW,
  fetchExistingKeys: async () => ({ race: [], run: [] }),
  writeWindow: async (plan) => { kbWrites.push(plan); return { written: 0 }; },
  log: () => {},
});
assert.deepEqual(kbWrites[0].raceRows.map((r) => r.official_grade), ["G3", "G1"], "kb の流れが公式の補正を通す");

console.log("verify-race-facts-official-grade-rows: OK");
