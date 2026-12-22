// /my の水神祭の部品の材料（src/pure/suijinsai.js）が、昨日までの7日の窓で、初1着の行を「新しい日から」「取れた分だけ」組むこと
// - 窓は今日の前日までの7日（月・年をまたいでも正しい）。決まり手の「恵まれ」と、結果の艇番が出走表と食い違うときの決まり手・進入は出さない
// - 選手名は出走表を先に、無ければ名簿。会場・艇番が取れなくても行は落とさない。外部接続なし
import assert from "node:assert/strict";
import { buildSuijinsaiRows, suijinsaiAsOf, suijinsaiWindow } from "../../src/pure/suijinsai.js";

assert.deepEqual(suijinsaiWindow("2026-12-22"), { from: "2026-12-15", to: "2026-12-21" });
assert.deepEqual(suijinsaiWindow("2026-01-03"), { from: "2025-12-27", to: "2026-01-02" }, "年をまたぐ");
assert.equal(suijinsaiAsOf("2026-12-22", "03:00"), "2026-12-21", "朝のジョブの前は基準の日を1日戻す");
assert.equal(suijinsaiAsOf("2026-12-22", "08:59"), "2026-12-21");
assert.equal(suijinsaiAsOf("2026-12-22", "09:00"), "2026-12-22");
assert.deepEqual(suijinsaiWindow("2028-03-01"), { from: "2028-02-23", to: "2028-02-29" }, "うるう日");

const course = { actual_course_1: 1, actual_course_2: 2, actual_course_3: 3, actual_course_4: 4, actual_course_5: 5, actual_course_6: 6 };
const src = {
  races: new Map([
    ["2026-12-21-17-05", { venue_code: "17", race_number: 5 }],
    ["2026-12-19-02-02", { venue_code: "02", race_number: 2 }],
  ]),
  entries: new Map([
    ["2026-12-21-17-05", [{ racer_id: 5601, boat_number: 4, player_name: "見本　青波" }, { racer_id: 4000, boat_number: 1, player_name: "別　人" }]],
    ["2026-12-19-02-02", [{ racer_id: 5588, boat_number: 6, player_name: "見本　凜太郎" }]],
  ]),
  results: new Map([
    ["2026-12-21-17-05", { race_id: "2026-12-21-17-05", rank1: 4, winning_technique: "まくり", ...course }],
    ["2026-12-19-02-02", { race_id: "2026-12-19-02-02", rank1: 6, winning_technique: "恵まれ", ...course, actual_course_6: 5 }],
  ]),
  profiles: new Map([
    [5601, { name: "見本青波", branch: "福岡", registration_period: "139期" }],
    [5588, { name: "見本凜太郎", branch: "東京", registration_period: "138期" }],
  ]),
};
const rows = buildSuijinsaiRows(
  [
    { racer_id: 5588, achieved_on: "2026-12-19", race_id: "2026-12-19-02-02" },
    { racer_id: 5601, achieved_on: "2026-12-21", race_id: "2026-12-21-17-05" },
  ],
  src,
);
assert.deepEqual(rows.map((r) => r.racerId), [5601, 5588], "新しい日から");
assert.deepEqual(
  [rows[0].name, rows[0].period, rows[0].branch, rows[0].venueCode, rows[0].raceNumber, rows[0].boat, rows[0].course, rows[0].technique],
  ["見本　青波", "139期", "福岡", "17", 5, 4, 4, "まくり"],
);
assert.equal(rows[1].technique, null, "恵まれは出さない");
assert.equal(rows[1].course, 5, "進入は結果の艇番のコース（6号艇が5コース）");

// 結果の艇番が出走表と食い違う: 決まり手・進入は出さない
const mismatched = buildSuijinsaiRows([{ racer_id: 5601, achieved_on: "2026-12-21", race_id: "2026-12-21-17-05" }], {
  ...src,
  results: new Map([["2026-12-21-17-05", { rank1: 1, winning_technique: "逃げ", ...course }]]),
});
assert.deepEqual([mismatched[0].technique, mismatched[0].course, mismatched[0].boat], [null, null, 4]);

// 取れない分があっても行は落とさない（名簿だけ・レースも出走表も無い）
const sparse = buildSuijinsaiRows([{ racer_id: 5601, achieved_on: "2026-12-21", race_id: "2026-12-21-99-01" }], {
  ...src,
  races: new Map(),
  entries: new Map(),
  results: new Map(),
});
assert.equal(sparse.length, 1);
assert.deepEqual([sparse[0].name, sparse[0].venueCode, sparse[0].boat, sparse[0].course, sparse[0].technique], ["見本青波", null, null, null, null]);

// 同じ日は race_id の順
const sameDay = buildSuijinsaiRows(
  [
    { racer_id: 1, achieved_on: "2026-12-21", race_id: "2026-12-21-05-09" },
    { racer_id: 2, achieved_on: "2026-12-21", race_id: "2026-12-21-02-03" },
  ],
  { races: new Map(), entries: new Map(), results: new Map(), profiles: new Map() },
);
assert.deepEqual(sameDay.map((r) => r.racerId), [2, 1]);
console.log("verify-suijinsai: OK");
