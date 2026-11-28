// 特別な節の補正（racerCareerSeries.js の SPECIAL_SERIES_RULES・gradeOverridesOf）がグレードと同じ組で種別も直し、facts の main・kb の書き手が race_series の節の種別より先に当てることを守る（data-gaps plan.md §3.1）
// - QC と QC シリーズ・CC とレディース CC は月間スケジュールで1つの節にまとまり、節の kind（g1・sg）が全レースに当たる。補正の組で g1/g3・sg/g2 に分ける
// - 公式が別の格で数えた節（whole）はグレードだけを直し、種別は節のまま（唐津のバトルトーナメントは公式の格が一般）
// - 補正に種別の並びが無い（古い呼び手）なら種別は節のまま。並びの数が違えば throw
// 外部接続なし（読み書きは偽の関数）
import assert from "node:assert/strict";
import { SPECIAL_SERIES_RULES, gradeOverridesOf, specialSeriesGroups } from "../lib/racerCareerSeries.js";
import { buildWindowRows, overrideMapsOf, runKbFacts } from "../lib/raceFactsKbJob.js";
import { buildMainWindowRows, runRaceFactsMainJob } from "../lib/raceFactsMainJob.js";

// 規則: split の種別はグレードの小文字（race_series.kind と同じ語）、whole は種別を直さない
for (const r of SPECIAL_SERIES_RULES) {
  if (r.kind === "split") {
    assert.equal(r.primarySeriesKind, r.primaryGrade.toLowerCase(), r.id);
    assert.equal(r.otherSeriesKind, r.otherGrade.toLowerCase(), r.id);
  } else {
    assert.equal(r.seriesKind, null, r.id);
  }
}

// gradeOverridesOf: QC（split）はトライアルに出た組が g1、残りが g3。唐津（whole）は G1 で種別は null（直さない）
const groups = specialSeriesGroups([
  { venue_code: 7, race_date: "2024-12-30", title: "第１３回クイーンズクライマックス／Ｇ３ＱＣシリーズ" },
  { venue_code: 7, race_date: "2024-12-31", title: "第１３回クイーンズクライマックス／Ｇ３ＱＣシリーズ" },
  { venue_code: 23, race_date: "2024-10-12", title: "バトルトーナメント" },
]);
assert.equal(groups.length, 2);
const qcRace = (day, n, stage, racers) => ({ race_id: `2024-12-${day}-07-${String(n).padStart(2, "0")}`, race_number: n, stage, racer_ids: racers });
const races = [
  qcRace(30, 11, "トライアル", [1, 2, 3, 4, 5, 6]),
  qcRace(31, 12, "優勝戦", [1, 2, 3, 7, 8, 9]),
  qcRace(30, 1, "予選", [21, 22, 23, 24, 25, 26]),
  qcRace(31, 2, "予選", [21, 22, 23, 27, 28, 29]),
  { race_id: "2024-10-12-23-01", race_number: 1, stage: "予選", racer_ids: [41, 42] },
];
const ov = gradeOverridesOf(groups, races);
const byId = Object.fromEntries(ov.raceIds.map((id, i) => [id, [ov.grades[i], ov.seriesKinds[i]]]));
assert.deepEqual(byId, {
  "2024-12-30-07-11": ["G1", "g1"],
  "2024-12-31-07-12": ["G1", "g1"],
  "2024-12-30-07-01": ["G3", "g3"],
  "2024-12-31-07-02": ["G3", "g3"],
  "2024-10-12-23-01": ["G1", null],
});

// overrideMapsOf
assert.equal(overrideMapsOf({ raceIds: ["a"], grades: ["G1"] }).kinds.size, 0, "種別の並びが無ければ種別は直さない");
assert.throws(() => overrideMapsOf({ raceIds: ["a"], grades: ["G1"], seriesKinds: [] }), /種別の数が違う/);
assert.throws(() => overrideMapsOf({ raceIds: ["a"], grades: [] }), /数が違う/);

// kb の書き手: 補正の種別が節の種別より先。補正の無いレースは節のまま
const kbRace = (id) => ({
  race_id: id, race_date: id.slice(0, 10), venue_code: Number(id.slice(11, 13)), race_number: Number(id.slice(14, 16)),
  venue_day_id: id.slice(0, 13), stage: "予選", has_result: true,
});
const KB_IDS = ["2024-12-30-07-01", "2024-12-30-07-11"];
const KB_WINDOW = {
  races: KB_IDS.map(kbRace),
  boats: KB_IDS.map((id) => ({ race_id: id, boat_number: 1, racer_id: 4001, finish_raw: "01" })),
  venueDays: [{ venue_day_id: "2024-12-30-07", race_grade: "G1", title: "QC" }],
  series: [{ venue_code: 7, start_date: "2024-12-26", end_date: "2024-12-31", kind: "g1" }],
};
const kindsOf = (rows) => rows.raceRows.map((r) => [r.race_id, r.race_grade, r.series_kind]);
const qcOverrides = { raceIds: ["2024-12-30-07-01"], grades: ["G3"], seriesKinds: ["g3"] };
const maps = overrideMapsOf(qcOverrides);
assert.deepEqual(kindsOf(buildWindowRows(KB_WINDOW, maps.grades, maps.kinds)), [
  ["2024-12-30-07-01", "G3", "g3"],
  ["2024-12-30-07-11", "G1", "g1"],
]);
const karatsu = overrideMapsOf({ raceIds: ["2024-12-30-07-01"], grades: ["G1"], seriesKinds: [null] });
assert.equal(buildWindowRows(KB_WINDOW, karatsu.grades, karatsu.kinds).raceRows[0].series_kind, "g1", "種別が null の補正は節のまま");
const kbWrites = [];
await runKbFacts({
  ranges: [{ from: "2024-12-16", to: "2025-01-01" }],
  overrides: qcOverrides,
  fetchWindow: async () => KB_WINDOW,
  fetchExistingKeys: async () => ({ race: [], run: [] }),
  writeWindow: async (plan) => { kbWrites.push(plan); return { written: 0 }; },
  log: () => {},
});
assert.deepEqual(kindsOf(kbWrites[0]), [["2024-12-30-07-01", "G3", "g3"], ["2024-12-30-07-11", "G1", "g1"]], "kb の CLI の流れでも補正の種別");
await assert.rejects(
  runKbFacts({ ranges: [], overrides: { ...qcOverrides, seriesKinds: [] }, fetchWindow: async () => KB_WINDOW, log: () => {} }),
  /種別の数が違う/,
);

// main の書き手: 同じく補正の種別が先
const RACE = { race_id: "2026-11-26-18-01", race_date: "2026-11-26", venue_code: 18, race_number: 1, start_time: "10:00:00", race_grade: "SG" };
const MAIN_WINDOW = {
  races: [RACE, { ...RACE, race_id: "2026-11-26-18-12", race_number: 12 }],
  entries: [], results: [], timings: [], exhibitions: [], conditions: [],
  seriesOf: () => ({ grade: "SG", kind: "sg" }),
};
const ccOverrides = { raceIds: [RACE.race_id], grades: ["G2"], seriesKinds: ["g2"] };
const mainMaps = overrideMapsOf(ccOverrides);
assert.deepEqual(kindsOf(buildMainWindowRows(MAIN_WINDOW, mainMaps.grades, mainMaps.kinds)), [
  [RACE.race_id, "G2", "g2"],
  ["2026-11-26-18-12", "SG", "sg"],
]);
assert.deepEqual(kindsOf(buildMainWindowRows(MAIN_WINDOW, mainMaps.grades)), [
  [RACE.race_id, "G2", "sg"],
  ["2026-11-26-18-12", "SG", "sg"],
], "種別の Map を渡さなければ節のまま");
const mainWrites = [];
await runRaceFactsMainJob({
  today: "2026-11-27", hourJst: 12, cursor: null,
  loadOverrides: async () => ccOverrides,
  fetchWindow: async () => MAIN_WINDOW,
  fetchExistingKeys: async () => ({ race: [], run: [] }),
  writeWindow: async (plan) => { mainWrites.push(plan); return { written: 0 }; },
  log: () => {},
});
assert.deepEqual(kindsOf(mainWrites[0])[0], [RACE.race_id, "G2", "g2"], "main の Cron の流れでも補正の種別");

console.log("verify-special-series-kind: OK");
