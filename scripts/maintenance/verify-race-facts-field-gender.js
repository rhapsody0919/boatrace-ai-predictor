// facts の書き手（raceFactsKb.js・raceFactsMain.js）が race_facts.field_gender を、欠場を除いた艇の選手の性別（racer_sex）から female・male・mixed・NULL で決め、215 の CHECK を通ることを守る（data-gaps plan.md §3.2）
// - 全員女子 female・全員男子 male・混ざれば mixed。艇が無い・1艇でも登番か性別が分からなければ NULL（推測で埋めない）
// - 欠場は kb が成績コード（K0・K1 → 着欄「欠」）、main が race_start_timings の着欄「欠」か成績コード。欠場の艇の性別は数えない
// - main の結果の前（着欄が無い）は出走表の全艇で決める。sexById を渡さなければ NULL
// 外部接続なし
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { RACE_FACT_COLUMNS, buildKbRaceFact, fieldGenderOf } from "../lib/raceFactsKb.js";
import { buildMainRaceFact } from "../lib/raceFactsMain.js";
import { RACE_FACTS_MIGRATION_SQL, RACE_FACTS_SAME_RACE_SQL, RACE_FACTS_FIELD_GENDER_SQL, RACE_FACTS_REFUND_BOATS_SQL, RACE_FACTS_OFFICIAL_GRADE_SQL } from "./verifyData/race-facts-migration-files.js";

// 登番 1〜6 は女子、11〜16 は男子、99 は racer_sex に無い
const SEX = new Map([1, 2, 3, 4, 5, 6].map((id) => [id, 2]).concat([11, 12, 13, 14, 15, 16].map((id) => [id, 1])));
const boats = (ids, absent = []) => ids.map((id, i) => ({ racer_id: id, absent: absent.includes(i + 1) }));

test("fieldGenderOf: 全員女子・全員男子・混ざる・分からない", () => {
  assert.equal(fieldGenderOf(boats([1, 2, 3, 4, 5, 6]), SEX), "female");
  assert.equal(fieldGenderOf(boats([11, 12, 13, 14, 15, 16]), SEX), "male");
  assert.equal(fieldGenderOf(boats([1, 2, 3, 4, 5, 16]), SEX), "mixed");
  assert.equal(fieldGenderOf(boats([1, 2, 3, 4, 5, 99]), SEX), null, "1艇でも性別が分からなければ NULL");
  assert.equal(fieldGenderOf(boats([1, 2, 3, 4, 5, null]), SEX), null, "登番が無ければ NULL");
  assert.equal(fieldGenderOf([], SEX), null, "艇が無ければ NULL");
  assert.equal(fieldGenderOf(boats([1, 2]), new Map([[1, 2], [2, 3]])), null, "1・2 の外の値は分からない扱い");
  assert.equal(fieldGenderOf(boats([1, 2, 3, 4, 5, 16], [6]), SEX), "female", "欠場の男子は数えない");
  assert.equal(fieldGenderOf(boats([1, 2, 3, 4, 5, 99], [6]), SEX), "female", "欠場の艇は性別が分からなくても NULL にしない");
  assert.equal(fieldGenderOf(boats([1, 2], [1, 2]), SEX), null, "全艇が欠場なら NULL");
});

const KB_RACE = {
  race_id: "2025-11-30-12-01", race_date: "2025-11-30", venue_code: 12, race_number: 1, stage: "予選",
  weather: "晴", wind_speed: 2, wave_height: 1, has_result: true,
};
const kbBoats = (ids, codes) => ids.map((id, i) => ({ race_id: KB_RACE.race_id, boat_number: i + 1, racer_id: id, finish_raw: codes?.[i] ?? "0" + (i + 1) }));

test("kb: 成績コードの欠場（K0・K1）を除き、sexById が無ければ NULL", () => {
  const meta = (b) => ({ grade: null, seriesKind: null, boats: b, sexById: SEX });
  assert.equal(buildKbRaceFact(KB_RACE, null, meta(kbBoats([1, 2, 3, 4, 5, 6]))).field_gender, "female");
  assert.equal(buildKbRaceFact(KB_RACE, null, meta(kbBoats([1, 2, 3, 4, 5, 16]))).field_gender, "mixed");
  assert.equal(buildKbRaceFact(KB_RACE, null, meta(kbBoats([1, 2, 3, 4, 5, 16], ["01", "02", "03", "04", "05", "K0"]))).field_gender, "female", "K0 は欠場");
  assert.equal(buildKbRaceFact(KB_RACE, null, meta(kbBoats([1, 2, 3, 4, 15, 6], ["01", "02", "03", "04", "K1", "05"]))).field_gender, "female", "K1 は欠場");
  assert.equal(buildKbRaceFact(KB_RACE, null, meta(kbBoats([1, 2, 3, 4, 5, 16], ["01", "02", "03", "04", "05", "S0"]))).field_gender, "mixed", "失格は出走");
  assert.equal(buildKbRaceFact(KB_RACE, null, meta(kbBoats([1, 2, 3, 4, 5, 16], ["01", "02", "03", "04", "05", null]))).field_gender, "mixed", "成績の無い艇は出走");
  assert.equal(buildKbRaceFact(KB_RACE, null, meta(kbBoats([11, 12, 13, 14, 15, 16]))).field_gender, "male");
  assert.equal(buildKbRaceFact(KB_RACE, null, { grade: null, seriesKind: null, boats: kbBoats([1, 2, 3, 4, 5, 6]) }).field_gender, null, "sexById が無ければ NULL");
});

const MAIN_RACE = { race_id: "2026-11-20-18-05", race_date: "2026-11-20", venue_code: 18, race_number: 5, start_time: "13:00:00" };
const entries = (ids) => ids.map((id, i) => ({ race_id: MAIN_RACE.race_id, boat_number: i + 1, racer_id: id }));

test("main: 着欄か成績コードの欠場を除き、結果の前は全艇", () => {
  const fact = (ids, timings = []) => buildMainRaceFact({ race: MAIN_RACE, entries: entries(ids), timings, sexById: SEX }).field_gender;
  assert.equal(fact([1, 2, 3, 4, 5, 6]), "female", "結果の前（着欄なし）は全艇");
  assert.equal(fact([1, 2, 3, 4, 5, 16]), "mixed");
  assert.equal(fact([11, 12, 13, 14, 15, 16]), "male");
  assert.equal(fact([1, 2, 3, 4, 5, 16], [{ boat_number: 6, finish_mark: "欠" }]), "female", "着欄「欠」は欠場");
  assert.equal(fact([1, 2, 3, 4, 5, 16], [{ boat_number: 6, official_finish_code: "K1" }]), "female", "成績コード K1 は欠場");
  assert.equal(fact([1, 2, 3, 4, 5, 16], [{ boat_number: 6, finish_mark: "F" }]), "mixed", "F は出走");
  assert.equal(fact([1, 2, 3, 4, 5, 16], [{ boat_number: 5, finish_mark: "欠" }]), "mixed", "欠場の艇番が違えば数える");
  assert.equal(fact([1, 2, 3, 4, 5, 99]), null);
  assert.equal(buildMainRaceFact({ race: MAIN_RACE, entries: entries([1, 2, 3, 4, 5, 6]) }).field_gender, null, "sexById が無ければ NULL");
});

const db = new PGlite();
before(async () => {
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;");
  await db.exec(`BEGIN;${RACE_FACTS_MIGRATION_SQL}${RACE_FACTS_SAME_RACE_SQL}${RACE_FACTS_FIELD_GENDER_SQL}${RACE_FACTS_REFUND_BOATS_SQL}${RACE_FACTS_OFFICIAL_GRADE_SQL}COMMIT;`);
});

const insert = (row) =>
  db.query(
    `INSERT INTO race_facts(${RACE_FACT_COLUMNS.join(", ")}) VALUES (${RACE_FACT_COLUMNS.map((_, i) => `$${i + 1}`).join(", ")})`,
    RACE_FACT_COLUMNS.map((c) => row[c]),
  );

test("組み立てた行は 215 の CHECK を通り、語彙の外は拒まれる", async () => {
  const female = buildKbRaceFact(KB_RACE, null, { grade: null, seriesKind: null, boats: kbBoats([1, 2, 3, 4, 5, 6]), sexById: SEX });
  const mixed = buildMainRaceFact({ race: MAIN_RACE, entries: entries([1, 2, 3, 4, 5, 16]), sexById: SEX });
  await insert(female);
  await insert(mixed);
  const got = (await db.query("SELECT race_id, field_gender FROM race_facts ORDER BY race_id")).rows;
  assert.deepEqual(got.map((r) => [r.race_id, r.field_gender]), [[KB_RACE.race_id, "female"], [MAIN_RACE.race_id, "mixed"]]);
  await assert.rejects(insert({ ...female, race_id: "2025-11-30-12-02", race_number: 2, field_gender: "women" }), /field_gender/);
});
