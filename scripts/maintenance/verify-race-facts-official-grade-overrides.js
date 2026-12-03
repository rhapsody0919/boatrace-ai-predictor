// 公式の格（race_facts.official_grade、223）に当てる特別な節の補正の並びが、split（QC・CC）の組の格だけを持ち、whole（バトルトーナメント）は持たないことを守る（db-draft race-facts-refund-boats）
// - gradeOverridesOf の officialGrades: split は組の格（grades と同じ）、whole は null（勝率の点の補正の G1 を公式の格に漏らさない）
// - overrideMapsOf の official: null を入れない。並びの無い呼び手は空（grades で代わりに埋めない）。数が違えば throw
// 外部接続なし（純関数だけ）
import assert from "node:assert/strict";
import { gradeOverridesOf, specialSeriesGroups } from "../lib/racerCareerSeries.js";
import { overrideMapsOf } from "../lib/raceFactsKbJob.js";

const BT = "ファン感謝３Ｄａｙｓボートレースバトルトーナメント";
const groups = specialSeriesGroups([
  { venue_code: 7, race_date: "2024-12-30", title: "第１３回クイーンズクライマックス／Ｇ３ＱＣシリーズ" },
  { venue_code: 7, race_date: "2024-12-31", title: "第１３回クイーンズクライマックス／Ｇ３ＱＣシリーズ" },
  { venue_code: 4, race_date: "2025-11-30", title: "ＳＧ第２８回チャレンジカップ／Ｇ２レディースチャレンジカップ" },
  { venue_code: 9, race_date: "2026-10-12", title: BT },
]);
assert.deepEqual(groups.map((g) => g.rule.id).sort(), ["battle-tournament", "cc", "qc"], "3つの節の組");

const race = (id, n, stage, racers) => ({ race_id: id, race_number: n, stage, racer_ids: racers });
const ov = gradeOverridesOf(groups, [
  race("2024-12-30-07-11", 11, "トライアル", [1, 2, 3, 4, 5, 6]),
  race("2024-12-30-07-01", 1, "予選", [21, 22, 23, 24, 25, 26]),
  race("2025-11-30-04-12", 12, "優勝戦", [31, 32, 33, 34, 35, 36]),
  race("2025-11-30-04-11", 11, "優勝戦", [41, 42, 43, 44, 45, 46]),
  race("2026-10-12-09-12", 12, "優勝戦", [51, 52, 53, 54, 55, 56]),
]);
const byId = Object.fromEntries(ov.raceIds.map((id, i) => [id, [ov.grades[i], ov.officialGrades[i]]]));
assert.deepEqual(byId, {
  "2024-12-30-07-01": ["G3", "G3"],
  "2024-12-30-07-11": ["G1", "G1"],
  "2025-11-30-04-11": ["G2", "G2"],
  "2025-11-30-04-12": ["SG", "SG"],
  "2026-10-12-09-12": ["G1", null],
}, "split は組の格、whole は公式の格を直さない");

// overrideMapsOf: null は Map に入れない（書き手は races・その日の格へ落ちる）
const maps = overrideMapsOf(ov);
assert.deepEqual([...maps.official], [
  ["2024-12-30-07-01", "G3"],
  ["2024-12-30-07-11", "G1"],
  ["2025-11-30-04-11", "G2"],
  ["2025-11-30-04-12", "SG"],
]);
assert.equal(maps.grades.get("2026-10-12-09-12"), "G1", "勝率の点の補正は今までどおり");

// 並びの無い呼び手は公式の補正なし（grades の G1 で埋めない）
assert.equal(overrideMapsOf({ raceIds: ["2026-10-12-09-12"], grades: ["G1"] }).official.size, 0);
assert.throws(() => overrideMapsOf({ raceIds: ["a", "b"], grades: ["G1", "G3"], officialGrades: ["G1"] }), /公式の格の数が違う/);

console.log("verify-race-facts-official-grade-overrides: OK");
