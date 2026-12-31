// マイグレーション 246（人気と実際の勝ち数の表2つと RPC get_racer_popularity_record）が2回当てられ、匿名は読めるが書けず、
// RPC がレースの日より前だけを足し、数え終えた日に抜けがあれば期間を名乗らないことを守る（docs/design/racer-popularity-record/）。
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";

// 番号は付け直しがあるので、名前で1つ探す（verify-outer-alert-live-migration.js と同じ形）
const DIR = new URL("../../docs/db-migration/", import.meta.url);
const FILES = readdirSync(DIR).filter((f) => /^\d{3}_racer_popularity_record\.sql$/.test(f));
assert.equal(FILES.length, 1, "docs/db-migration の *_racer_popularity_record.sql は1本");
const SQL = readFileSync(new URL(FILES[0], DIR), "utf8");

// Supabase の既定（新しい表は anon にも ALL）を再現し、REVOKE で外れることを見る
const ROLES = [
  "CREATE ROLE anon",
  "CREATE ROLE authenticated",
  "CREATE ROLE service_role BYPASSRLS",
  "GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role",
  "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role",
];
const apply = (db) => db.exec(`BEGIN;\n${SQL}\nCOMMIT;`);
const boot = async () => {
  const db = new PGlite();
  await db.exec(ROLES.join("; "));
  await apply(db);
  return db;
};
const putDay = (db, date) => db.query("INSERT INTO racer_popularity_days(race_date, races, excluded, rule_version) VALUES ($1, 1, '{}', 1)", [date]);
const putRacer = (db, id, date, runs) =>
  db.query("INSERT INTO racer_popularity_daily VALUES ($1, $2, $3, 1, 1, 0.5, 1.25)", [id, date, runs]);
const read = async (db, ids, before, days = 365) =>
  (
    await db.query(
      "SELECT racer_id, runs, wins, win_exp::float8 AS win_exp, period_start::text AS s, period_end::text AS e FROM get_racer_popularity_record($1, $2, $3)",
      [ids, before, days],
    )
  ).rows.sort((a, b) => a.racer_id - b.racer_id);

test("db-apply の検査で拒否が無く、2回当てて落ちず、RLS が有効", async () => {
  assert.deepEqual(inspectMigration(SQL).rejections, []);
  const db = await boot();
  await apply(db);
  const t = await db.query("SELECT relrowsecurity FROM pg_class WHERE relname IN ('racer_popularity_daily', 'racer_popularity_days')");
  assert.deepEqual(t.rows, [{ relrowsecurity: true }, { relrowsecurity: true }]);
});

test("レースの日の当日は足さず、走の無い選手は runs 0、窓の外は足さない", async () => {
  const db = await boot();
  for (const d of ["2026-10-01", "2026-10-02", "2026-10-03"]) await putDay(db, d);
  await putRacer(db, 1, "2026-10-01", 2);
  await putRacer(db, 1, "2026-10-02", 3);
  await putRacer(db, 1, "2026-10-03", 4);
  assert.deepEqual(await read(db, [1, 2], "2026-10-03"), [
    { racer_id: 1, runs: 5, wins: 2, win_exp: 1, s: "2026-10-01", e: "2026-10-02" },
    { racer_id: 2, runs: 0, wins: 0, win_exp: 0, s: "2026-10-01", e: "2026-10-02" },
  ]);
  assert.equal((await read(db, [1], "2026-10-03", 1))[0].runs, 3, "窓は直近 p_days 日");
});

test("数え終えた日が無い・抜けがあると期間は NULL で、数も出さない", async () => {
  const db = await boot();
  assert.deepEqual(await read(db, [1], "2026-10-05"), [{ racer_id: 1, runs: 0, wins: 0, win_exp: 0, s: null, e: null }]);
  await putDay(db, "2026-10-01");
  await putDay(db, "2026-10-03");
  await putRacer(db, 1, "2026-10-01", 2);
  assert.deepEqual(await read(db, [1], "2026-10-05"), [{ racer_id: 1, runs: 0, wins: 0, win_exp: 0, s: null, e: null }]);
});

test("選手は12人まで、日数は1〜365に切る", async () => {
  const db = await boot();
  await putDay(db, "2026-10-01");
  const ids = Array.from({ length: 13 }, (_, i) => i + 1);
  assert.equal((await read(db, ids, "2026-10-02")).length, 12);
  assert.equal((await read(db, [1], "2027-10-02", 9999))[0].e, null, "365日より前の日は窓の外");
  assert.equal((await read(db, [1], "2026-10-02", 0))[0].e, "2026-10-01", "0 は 1 日");
});

test("同じ選手を2回渡しても2倍にならず、2次元の配列でも12行まで、NULL の要素は返さない", async () => {
  const db = await boot();
  await putDay(db, "2026-10-01");
  await putRacer(db, 1, "2026-10-01", 2);
  assert.deepEqual((await read(db, [1, 1], "2026-10-02")).map((r) => [r.racer_id, r.runs]), [[1, 2]]);
  assert.deepEqual((await read(db, [1, null], "2026-10-02")).map((r) => r.racer_id), [1]);
  const two = await db.query(
    "SELECT racer_id FROM get_racer_popularity_record(ARRAY[[1,2,3,4,5,6,7,8],[9,10,11,12,13,14,15,16]], '2026-10-02')",
  );
  assert.equal(two.rows.length, 12);
});

test("日数の NULL は365日", async () => {
  const db = await boot();
  for (const d of ["2026-10-01", "2026-10-02"]) await putDay(db, d);
  await putRacer(db, 1, "2026-10-01", 2);
  assert.equal((await read(db, [1], "2026-10-03", null))[0].runs, 2);
});

test("件数の矛盾は拒み、匿名は SELECT と RPC だけ", async () => {
  const db = await boot();
  await assert.rejects(db.query("INSERT INTO racer_popularity_daily VALUES (1, '2026-10-01', 1, 1, 2, 0, 0)"), /check/);
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`SET ROLE ${role}`);
    assert.equal((await read(db, [1], "2026-10-02")).length, 1);
    await db.query("SELECT count(*) FROM racer_popularity_daily");
    for (const sql of [
      "INSERT INTO racer_popularity_days(race_date, races, excluded, rule_version) VALUES ('2026-10-01', 1, '{}', 1)",
      "UPDATE racer_popularity_daily SET runs = 0",
      "DELETE FROM racer_popularity_daily",
      "TRUNCATE racer_popularity_days",
    ]) {
      await assert.rejects(db.exec(sql), /permission denied/, `${role}: ${sql}`);
    }
    await db.exec("RESET ROLE");
  }
});
