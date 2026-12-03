// マイグレーション 219 の facts 版の2本（compute_st_course_baseline_facts・compute_nige_second_by_course_facts）が、同じ入力から 094 の今の関数と同じ行を出し、差が出る場面では案の向きにだけずれることを守る（docs/design/course-baseline-facts/db-draft.md「試験」）
//   - PGlite に古い表（races・race_results・race_entries・race_start_timings）の縮約を作り、094・212・213・215・219 を流す
//   - 同じ場面を古い表と、facts の書き手（buildMainRaceFact・buildMainRunFacts）で作った行の両方に入れ、2組の関数の出す行が全部同じ
//     （F・ST の無い艇・同じ ST・級の無い艇・前付け・逃げでない1着・1着が2コースの逃げ・2着の無いレース・1号艇の進入が無いレース・不成立・kb の行）
//   - 差の向き: race_results の行が無い艇は facts だけ、entry_course が範囲外の艇は古いだけ、1着の艇の出走表が無いレースは古いだけが逃げ、
//     entry_course と actual_course が食い違う艇は entry_course のコースへ移る
//   - db-apply の検査で拒否が無い。2回流しても落ちない
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";
import { RACE_FACT_COLUMNS, RUN_FACT_COLUMNS } from "../lib/raceFactsKb.js";
import { buildMainRaceFact, buildMainRunFacts } from "../lib/raceFactsMain.js";
import {
  RACE_FACTS_MIGRATION_SQL,
  RACE_FACTS_SAME_RACE_SQL,
  RACE_FACTS_FIELD_GENDER_SQL,
  RACE_FACTS_REFUND_BOATS_SQL,
  RACE_FACTS_OFFICIAL_GRADE_SQL,
} from "./verifyData/race-facts-migration-files.js";

const read = (f) => readFileSync(new URL(`../../docs/db-migration/${f}`, import.meta.url), "utf8");
const SQL_094 = read("094_course_baselines.sql");
const SQL_219 = read("219_course_baseline_facts_functions.sql");

const OLD_TABLES = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE TABLE races (race_id text PRIMARY KEY, race_date date NOT NULL, venue_code smallint NOT NULL, race_number smallint NOT NULL);
CREATE TABLE race_results (race_id text PRIMARY KEY, rank1 smallint, rank2 smallint, rank3 smallint, rank4 smallint, rank5 smallint, rank6 smallint,
  winning_technique text, actual_course_1 smallint, actual_course_2 smallint, actual_course_3 smallint, actual_course_4 smallint,
  actual_course_5 smallint, actual_course_6 smallint);
CREATE TABLE race_entries (race_id text, boat_number smallint, racer_id integer, grade text, PRIMARY KEY (race_id, boat_number));
CREATE TABLE race_start_timings (race_id text, boat_number smallint, start_timing numeric(4,2), is_flying boolean NOT NULL DEFAULT false,
  entry_course smallint, PRIMARY KEY (race_id, boat_number));`;

async function makeDb() {
  const db = new PGlite();
  await db.exec(OLD_TABLES);
  for (const sql of [SQL_094, RACE_FACTS_MIGRATION_SQL, RACE_FACTS_SAME_RACE_SQL, RACE_FACTS_FIELD_GENDER_SQL, RACE_FACTS_REFUND_BOATS_SQL, RACE_FACTS_OFFICIAL_GRADE_SQL, SQL_219, SQL_219]) await db.exec(sql);
  return db;
}

const insert = (db, table, cols, row) =>
  db.query(`INSERT INTO ${table}(${cols.join(",")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")})`, cols.map((c) => row[c] ?? null));

/**
 * 1レースを古い表と facts の両方に入れる
 * @param {{ id: string, result?: { order: Array<number|null>, tech?: string, actual: Array<number|null> }|null, noResultRow?: boolean,
 *   boats: Array<{ b: number, grade?: string|null, st?: number|null, f?: boolean, entry?: number|null, noTiming?: boolean, noEntry?: boolean }> }} spec
 */
function resultRow(spec) {
  if (!spec.result) return null;
  const row = { race_id: spec.id, winning_technique: spec.result.tech ?? null };
  for (let i = 1; i <= 6; i += 1) {
    row[`rank${i}`] = spec.result.order[i - 1] ?? null;
    row[`actual_course_${i}`] = spec.result.actual[i - 1] ?? null;
  }
  return row;
}

const entryRow = (id, boat) => ({ race_id: id, boat_number: boat.b, racer_id: 4000 + boat.b, grade: boat.grade === undefined ? "B1" : boat.grade });
const timingRow = (id, boat) => ({ race_id: id, boat_number: boat.b, start_timing: boat.st ?? null, is_flying: boat.f === true, entry_course: boat.entry ?? null });

async function addRace(db, spec) {
  const race = { race_id: spec.id, race_date: spec.id.slice(0, 10), venue_code: Number(spec.id.slice(11, 13)), race_number: Number(spec.id.slice(14, 16)) };
  await insert(db, "races", Object.keys(race), race);
  const result = spec.noResultRow ? null : resultRow(spec);
  if (result) await insert(db, "race_results", Object.keys(result), result);
  const entries = spec.boats.filter((b) => !b.noEntry).map((b) => entryRow(spec.id, b));
  const timings = spec.boats.filter((b) => !b.noTiming).map((b) => timingRow(spec.id, b));
  for (const e of entries) await insert(db, "race_entries", Object.keys(e), e);
  for (const t of timings) await insert(db, "race_start_timings", Object.keys(t), t);
  await insert(db, "race_facts", RACE_FACT_COLUMNS, buildMainRaceFact({ race, result, entries, timings }));
  for (const run of buildMainRunFacts(race, entries, { result, timings })) await insert(db, "run_facts", RUN_FACT_COLUMNS, run);
}

const boats6 = (sts, extra = {}) => sts.map((st, i) => ({ b: i + 1, st, grade: ["A1", "A2", "B1", "B2", "A1", "B1"][i], ...(extra[i + 1] ?? {}) }));
const straight = [1, 2, 3, 4, 5, 6];

/** 差の出ない場面（entry_course は無いか actual_course と同じ） */
const SAME_SCENES = [
  // 枠なり・逃げ。5号艇が F、6号艇は ST 無し、2・3号艇は entry_course が同じ
  { id: "2026-01-10-01-01", result: { order: [1, 2, 3, 4, 5, 6], tech: "逃げ", actual: straight },
    boats: boats6([0.12, 0.05, 0.2, 0.18, -0.01, null], { 2: { entry: 2 }, 3: { entry: 3 }, 5: { f: true } }) },
  // 前付け（2号艇が1コース）。差しで2号艇が1着（逃げでない）。同じ ST の艇・級の無い艇
  { id: "2026-01-10-01-02", result: { order: [2, 1, 4, 3, 6, 5], tech: "差し", actual: [2, 1, 3, 4, 5, 6] },
    boats: boats6([0.15, 0.15, 0.08, 0.3, 0.22, 0.11], { 3: { grade: null } }) },
  // 前付けの2号艇が1コースで逃げ（逃げに数える）。2着は1号艇の2コース
  { id: "2026-01-11-02-01", result: { order: [2, 1, 3, 4, 5, 6], tech: "逃げ", actual: [2, 1, 3, 4, 5, 6] },
    boats: boats6([0.1, 0.09, 0.14, 0.02, 0.17, 0.25], { 1: { entry: 2 }, 2: { entry: 1 } }) },
  // 決まり手は逃げだが1着が2コース（逃げに数えない）
  { id: "2026-01-11-02-02", result: { order: [2, 3, 1, 4, 5, 6], tech: "逃げ", actual: straight },
    boats: boats6([0.2, 0.06, 0.13, 0.16, 0.19, 0.04]) },
  // 2着の無いレース（逃げの母数の外、ST は数える）
  { id: "2026-01-12-02-03", result: { order: [1, null, null, null, null, null], tech: "逃げ", actual: straight },
    boats: boats6([0.11, 0.12, 0.13, 0.14, 0.15, 0.16]) },
  // 1号艇の進入が無いレース（逃げの母数の外、1号艇は ST の外）
  { id: "2026-01-12-01-04", result: { order: [1, 3, 2, 4, 5, 6], tech: "逃げ", actual: [null, 2, 3, 4, 5, 6] },
    boats: boats6([0.1, 0.18, 0.07, 0.21, 0.09, 0.3]) },
  // 不成立（着が無い。ST は数える、逃げの外）
  { id: "2026-01-13-01-05", result: { order: [null, null, null, null, null, null], actual: straight },
    boats: boats6([0.14, 0.31, 0.26, 0.04, 0.12, 0.33]) },
];

/** kb の行（era='kb' は数えない） */
async function addKb(db) {
  const id = "2025-11-30-01-01";
  await db.query(
    "INSERT INTO race_facts(race_id, era, race_date, venue_code, race_number, has_result, rule_version, technique, racer_ids, finish_order) VALUES ($1,'kb','2025-11-30',1,1,true,1,'逃げ',$2,$3)",
    [id, [1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6]],
  );
  for (let b = 1; b <= 6; b += 1) {
    await db.query(
      "INSERT INTO run_facts(race_id, boat_number, era, race_date, racer_id, racer_class, course, start_timing, is_flying, rule_version) VALUES ($1,$2,'kb','2025-11-30',$3,'A1',$2,0.01,false,1)",
      [id, b, b],
    );
  }
}

const rowsOf = async (db, fn) => (await db.query(`SELECT * FROM ${fn}()`)).rows;
const both = async (db) => ({
  stOld: await rowsOf(db, "compute_st_course_baseline"),
  stNew: await rowsOf(db, "compute_st_course_baseline_facts"),
  ngOld: await rowsOf(db, "compute_nige_second_by_course"),
  ngNew: await rowsOf(db, "compute_nige_second_by_course_facts"),
});
const runsBy = (rows) => Object.fromEntries(rows.map((r) => [`${r.course}-${r.grade}`, r.runs]));
const totalsBy = (rows) => Object.fromEntries(rows.map((r) => [r.venue_code, [r.total_races, r.nige_races]]));

async function baseDb() {
  const db = await makeDb();
  for (const s of SAME_SCENES) await addRace(db, s);
  await addKb(db);
  return db;
}

test("db-apply の検査で拒否が無い", () => {
  assert.deepEqual(inspectMigration(SQL_219).rejections, []);
});

test("差の出ない場面では、094 と 219 の出す行が全部同じ（kb の行は数えない）", async () => {
  const { stOld, stNew, ngOld, ngNew } = await both(await baseDb());
  assert.ok(stOld.length >= 8 && ngOld.length >= 2, "場面が空でない");
  assert.ok(stOld.some((r) => r.breakout_count > 0), "抜出が1つはある");
  assert.deepEqual(new Set(ngOld.map((r) => r.venue_code)), new Set([1, 2]), "2会場とも逃げがある");
  assert.deepEqual(stNew, stOld);
  assert.deepEqual(ngNew, ngOld);
  assert.equal(String(stNew[0].window_start.toISOString()).slice(0, 10), "2026-01-10", "窓は本体の期間だけ");
});

test("race_results の行が無く ST と entry_course がある艇は facts にだけ入る", async () => {
  const db = await baseDb();
  await addRace(db, { id: "2026-01-14-01-01", noResultRow: true,
    boats: [{ b: 1, st: 0.1, grade: "A1", entry: 1 }] });
  const { stOld, stNew } = await both(db);
  const before = runsBy(stOld);
  assert.equal(runsBy(stNew)["1-A1"], before["1-A1"] + 1);
});

test("entry_course が 1〜6 の外の艇は古い関数にだけ入る（actual_course へ戻らない）", async () => {
  const db = await baseDb();
  await addRace(db, { id: "2026-01-14-01-02", result: { order: [1, 2, 3, 4, 5, 6], tech: "まくり", actual: straight },
    boats: boats6([0.1, 0.1, 0.1, 0.1, 0.1, 0.1], { 3: { entry: 7 } }) });
  const { stOld, stNew } = await both(db);
  assert.equal(runsBy(stNew)["3-B1"], runsBy(stOld)["3-B1"] - 1);
});

test("1着の艇の出走表が無いレースは古い関数だけが逃げに数える", async () => {
  const db = await baseDb();
  await addRace(db, { id: "2026-01-14-01-03", result: { order: [1, 2, 3, 4, 5, 6], tech: "逃げ", actual: straight },
    boats: boats6([0.1, 0.12, 0.14, 0.16, 0.18, 0.2], { 1: { noEntry: true } }) });
  const { ngOld, ngNew } = await both(db);
  // 1号艇の run_facts が無いので facts は1号艇の進入も無く、レースごと母数の外
  assert.deepEqual(totalsBy(ngNew)[1], [totalsBy(ngOld)[1][0] - 1, totalsBy(ngOld)[1][1] - 1]);
});

test("entry_course と actual_course が食い違う艇は entry_course のコースへ移る", async () => {
  const db = await baseDb();
  await addRace(db, { id: "2026-01-14-01-04", result: { order: [2, 1, 3, 4, 5, 6], tech: "差し", actual: straight },
    boats: boats6([0.1, 0.1, 0.1, 0.1, 0.1, 0.1], { 4: { entry: 5 } }) });
  const { stOld, stNew } = await both(db);
  const o = runsBy(stOld);
  const n = runsBy(stNew);
  assert.equal(n["4-B2"], (o["4-B2"] ?? 0) - 1);
  assert.equal(n["5-B2"], (o["5-B2"] ?? 0) + 1);
});
