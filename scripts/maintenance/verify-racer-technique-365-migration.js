// マイグレーション 238（racer_course_technique_stats に直近365日の4列を足し、compute_racer_course_technique_stats を作り直す）が、
// 旧版の19列を1つも変えず、4列を決まり手どおりに数え、2回流しても落ちず、権限が service_role だけであることを守る
// 手元の PGlite（外部接続なし）。表・旧関数の本文は 098 のファイルから切り出して使う
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";

const DIR = new URL("../../docs/db-migration/", import.meta.url);
const read = (num) => {
  const f = readdirSync(DIR).filter((n) => n.startsWith(`${num}_`) && n.endsWith(".sql"));
  assert.equal(f.length, 1, `マイグレーション ${num} が1つ見つからない`);
  return readFileSync(new URL(f[0], DIR), "utf8");
};
const m098 = read("098");
const m238 = read("238");
const pick = (re) => {
  const m = m098.match(re);
  assert.ok(m, `098 から切り出せない: ${re}`);
  return m[0];
};
const BASELINE = pick(/CREATE TABLE IF NOT EXISTS venue_course_technique_baseline \(.*?\n\);\n/s);
const STATS = pick(/CREATE TABLE IF NOT EXISTS racer_course_technique_stats \(.*?\n\);\n/s);
const OLD_FN = pick(/CREATE OR REPLACE FUNCTION compute_racer_course_technique_stats\(\).*?\n\$\$;\n/s);

const day = (offset) => {
  const d = new Date(Date.now() + 9 * 3600e3 - offset * 86400e3);
  return d.toISOString().slice(0, 10);
};

async function setup() {
  const db = new PGlite();
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;");
  await db.exec(`CREATE TABLE races(race_id TEXT PRIMARY KEY, race_date DATE NOT NULL, venue_code SMALLINT NOT NULL, race_grade TEXT);
CREATE TABLE race_results(race_id TEXT PRIMARY KEY, rank1 SMALLINT, winning_technique TEXT, is_cancelled BOOLEAN, is_no_race BOOLEAN,
  actual_course_1 SMALLINT, actual_course_2 SMALLINT, actual_course_3 SMALLINT, actual_course_4 SMALLINT, actual_course_5 SMALLINT, actual_course_6 SMALLINT);
CREATE TABLE race_entries(race_id TEXT NOT NULL, boat_number SMALLINT NOT NULL, racer_id INTEGER, is_absent BOOLEAN, PRIMARY KEY(race_id, boat_number));`);
  await db.exec(BASELINE);
  await db.exec(STATS);
  await db.exec(OLD_FN);
  // 選手 7001 は全艇コース=艇番。レースごとに1着の艇と決まり手を変える
  const scenes = [
    // [何日前, 1着の艇, 決まり手]
    [10, 3, "まくり"], [20, 4, "まくり差し"], [30, 2, "差し"], [40, 3, "まくり差し"],
    [100, 3, "まくり"], [200, 3, "逃げ"], [400, 3, "まくり"], [500, 3, "差し"],
  ];
  let n = 0;
  for (const [ago, winner, tech] of scenes) {
    const id = `${day(ago)}-05-${String(++n).padStart(2, "0")}`;
    await db.query("INSERT INTO races VALUES ($1,$2,5,'ippan')", [id, day(ago)]);
    await db.query("INSERT INTO race_results VALUES ($1,$2,$3,false,false,1,2,3,4,5,6)", [id, winner, tech]);
    for (let b = 1; b <= 6; b++) await db.query("INSERT INTO race_entries VALUES ($1,$2,$3,false)", [id, b, b === 3 ? 7001 : 8000 + b]);
  }
  return db;
}

const OLD_COLS = ["racer_id", "course", "window_start", "window_end", "window_days", "runs", "nige_count", "nige_rate", "nige_expected",
  "makuri_count", "makuri_rate", "makuri_expected", "nigashi_count", "nigashi_rate", "nigashi_expected", "runs_90d", "nige_rate_90d", "makuri_rate_90d", "nigashi_rate_90d"];
const oldRows = async (db) => (await db.query(`SELECT ${OLD_COLS.join(",")} FROM compute_racer_course_technique_stats() ORDER BY racer_id, course`)).rows;

test("旧版の19列は、新版でも1つも変わらない", async () => {
  const db = await setup();
  const before = await oldRows(db);
  assert.ok(before.length > 0);
  await db.exec(m238);
  assert.deepEqual(await oldRows(db), before);
});

test("直近365日の4列は、窓の中の走だけを決まり手どおりに数える", async () => {
  const db = await setup();
  await db.exec(m238);
  const { rows } = await db.query("SELECT course, runs, runs_365, makuri_365, makurizashi_365, sashi_365 FROM compute_racer_course_technique_stats() WHERE racer_id = 7001 ORDER BY course");
  // 選手 7001 は艇番3＝コース3。365日以内は 10・20・30・40・100・200 日前の6走（400・500日前は窓の外）
  // 艇3が1着の走だけ数える（20日前は艇4・30日前は艇2が1着で、自艇ではない）。まくり: 10・100日前、まくり差し: 40日前、差し: 0（500日前は窓の外）
  assert.deepEqual(rows, [{ course: 3, runs: 8, runs_365: 6, makuri_365: 2, makurizashi_365: 1, sashi_365: 0 }]);
});

test("2回流しても落ちない・権限は service_role だけ・既定値は残らない", async () => {
  const db = await setup();
  await db.exec(m238);
  await db.exec("DROP FUNCTION IF EXISTS public.compute_racer_course_technique_stats()"); // 2回目の前提: 関数がある状態で DROP → CREATE が通る
  await db.exec(m238);
  const priv = await db.query(`SELECT has_function_privilege('anon','public.compute_racer_course_technique_stats()','EXECUTE') a,
    has_function_privilege('authenticated','public.compute_racer_course_technique_stats()','EXECUTE') u,
    has_function_privilege('service_role','public.compute_racer_course_technique_stats()','EXECUTE') s`);
  assert.deepEqual(priv.rows[0], { a: false, u: false, s: true });
  const def = await db.query("SELECT count(*)::int c FROM information_schema.columns WHERE table_name='racer_course_technique_stats' AND column_name LIKE '%\\_365' AND column_default IS NOT NULL");
  assert.equal(def.rows[0].c, 0);
  const cfg = await db.query("SELECT proconfig FROM pg_proc WHERE proname='compute_racer_course_technique_stats'");
  assert.deepEqual(cfg.rows[0].proconfig, ["search_path=public, pg_temp"]);
});

test("238: db-apply の検査で拒否が無く、ファイル自身の BEGIN〜COMMIT で当たる", () => {
  const r = inspectMigration(m238);
  assert.deepEqual(r.rejections, []);
  assert.equal(r.mode, "file-transaction");
});
