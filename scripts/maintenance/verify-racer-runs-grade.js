// get_racer_runs の行を6表の形に戻すときのグレードは race_facts.official_grade（古い読みの races.race_grade と同じ値）で、勝率の点の格 race_grade ではないことを守る
import assert from "node:assert/strict";
import { officialGradeOf, tablesFromRacerRuns } from "../../src/pure/racerRunsTables.js";

const run = (n, race) => ({ race_id: `2026-11-20-05-0${n}`, race_date: "2026-11-20", boat_number: 1, racer_class: "A1", f_count: 0, is_late_start: false, boats: [], race });

const runs = [
  run(1, { venue_code: 5, official_grade: "G1", race_grade: "SG" }),
  run(2, { venue_code: 5, official_grade: null, race_grade: "G2" }),
  run(3, null),
];
assert.deepEqual(runs.map(officialGradeOf), ["G1", null, null], "official_grade だけを読む。race_grade（勝率の点の格）には落とさない");
const { raceRows } = tablesFromRacerRuns(runs, officialGradeOf);
assert.deepEqual(raceRows.map((r) => r.race_grade), ["G1", null, null], "races の行の race_grade になる");
console.log("verify-racer-runs-grade: OK");
