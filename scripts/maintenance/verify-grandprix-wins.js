#!/usr/bin/env node
/**
 * グランプリの特集の出場18人のこの1年の優勝（grandPrixWinsOf）が、優勝戦の1着だけを数え、節の名前・格を補い、新しい順・0回の人も行ありで返すこと。
 * DB 接続は不要（純関数に作った行を渡す）。
 *
 * 守ること:
 *   - 優勝戦は「優勝戦」を含み「準優」を含まない種別（全角・接尾つきの「ツッキー優勝戦」も数え、準優勝戦は数えない）
 *   - 1着は rank1 の艇番の選手だけ。不成立（no_race）は数えない。返還（partial_refund）は数える
 *   - 節の名前は race_title、無ければ race_series の title（順延の3日の内の優勝戦も同じ節）。格は races.race_grade、無ければ race_series.grade
 *   - 選手の並びは渡した順。優勝の無い人も wins を空で返す。wins は新しい順
 *   - 期間は今日の1年前の翌日〜今日（閏年の 2/29 を含む）
 */
import assert from "node:assert/strict";
import { grandPrixWinsOf, isFinalStage, winsPeriodOf } from "../../src/pure/grandPrixWins.js";

assert.equal(isFinalStage("優勝戦"), true);
assert.equal(isFinalStage("ツッキー優勝戦"), true);
assert.equal(isFinalStage("Ｗ優勝戦"), true);
assert.equal(isFinalStage("準優勝戦"), false);
assert.equal(isFinalStage("準優勝戦前半"), false);
assert.equal(isFinalStage(null), false);

assert.deepEqual(winsPeriodOf("2026-12-04"), { from: "2025-12-05", to: "2026-12-04" });
assert.deepEqual(winsPeriodOf("2028-02-29"), { from: "2027-03-01", to: "2028-02-29" });

const racers = [
  { toban: 1, name: "甲" },
  { toban: 2, name: "乙" },
  { toban: 3, name: "丙" },
];
const entries = [
  // 甲: 12-01 優勝（race_title あり）、03-10 優勝（race_title 無し・格無し → 節で補う、順延で予定の最終日の2日後）
  { race_id: "2025-12-21-12-12", boat_number: 1, racer_id: 1 },
  { race_id: "2026-03-10-02-12", boat_number: 3, racer_id: 1 },
  // 甲: 準優勝戦の1着は数えない
  { race_id: "2026-03-09-02-11", boat_number: 1, racer_id: 1 },
  // 乙: 優勝戦で2着
  { race_id: "2025-12-21-12-12", boat_number: 2, racer_id: 2 },
  // 乙: 不成立の優勝戦は数えない、返還ありの優勝戦は数える
  { race_id: "2026-05-05-24-12", boat_number: 1, racer_id: 2 },
  { race_id: "2026-06-06-24-12", boat_number: 4, racer_id: 2 },
  // 名簿の外の選手の優勝は返さない
  { race_id: "2026-07-07-01-12", boat_number: 1, racer_id: 99 },
];
const conditions = [
  { race_id: "2025-12-21-12-12", race_stage: "優勝戦", race_title: "ＳＧ第４０回グランプリ" },
  { race_id: "2026-03-10-02-12", race_stage: "優勝戦", race_title: null },
  { race_id: "2026-03-09-02-11", race_stage: "準優勝戦", race_title: null },
  { race_id: "2026-05-05-24-12", race_stage: "優勝戦", race_title: "a" },
  { race_id: "2026-06-06-24-12", race_stage: "ツッキー優勝戦", race_title: null },
  { race_id: "2026-07-07-01-12", race_stage: "優勝戦", race_title: "b" },
];
const results = [
  { race_id: "2025-12-21-12-12", rank1: 1, race_status: "normal" },
  { race_id: "2026-03-10-02-12", rank1: 3, race_status: null },
  { race_id: "2026-03-09-02-11", rank1: 1, race_status: "normal" },
  { race_id: "2026-05-05-24-12", rank1: 1, race_status: "no_race" },
  { race_id: "2026-06-06-24-12", rank1: 4, race_status: "partial_refund" },
  { race_id: "2026-07-07-01-12", rank1: 1, race_status: "normal" },
];
const races = [
  { race_id: "2025-12-21-12-12", venue_code: 12, race_grade: "SG" },
  { race_id: "2026-03-10-02-12", venue_code: 2, race_grade: null },
  { race_id: "2026-06-06-24-12", venue_code: 24, race_grade: "ippan" },
];
const series = [
  { venue_code: 2, start_date: "2026-03-03", end_date: "2026-03-08", title: "戸田の節", grade: "G3" },
  { venue_code: 2, start_date: "2026-02-20", end_date: "2026-02-25", title: "前の節", grade: "G1" },
  { venue_code: 24, start_date: "2026-06-01", end_date: "2026-06-06", title: "大村の節", grade: "ippan" },
];

const out = grandPrixWinsOf({ racers, entries, conditions, results, races, series });
assert.deepEqual(out.map((r) => r.toban), [1, 2, 3]);
assert.deepEqual(out[0].wins, [
  { raceId: "2026-03-10-02-12", date: "2026-03-10", venueCode: 2, grade: "G3", title: "戸田の節" },
  { raceId: "2025-12-21-12-12", date: "2025-12-21", venueCode: 12, grade: "SG", title: "SG第40回グランプリ" },
]);
assert.deepEqual(out[1].wins, [
  { raceId: "2026-06-06-24-12", date: "2026-06-06", venueCode: 24, grade: "一般", title: "大村の節" },
]);
assert.deepEqual(out[2].wins, []);

// 順延の日数を超えた優勝戦は、前の節の名前を付けない
const far = grandPrixWinsOf({
  racers,
  entries: [{ race_id: "2026-03-20-02-12", boat_number: 1, racer_id: 3 }],
  conditions: [{ race_id: "2026-03-20-02-12", race_stage: "優勝戦", race_title: null }],
  results: [{ race_id: "2026-03-20-02-12", rank1: 1 }],
  races: [],
  series,
});
assert.deepEqual(far[2].wins, [{ raceId: "2026-03-20-02-12", date: "2026-03-20", venueCode: 2, grade: null, title: null }]);

console.log("verify-grandprix-wins: OK");
