// マイグレーション *_race_odds_near.sql（締切2分前・1分前の3連単オッズの表）が、2回当てられ、匿名に何も開けず service_role だけが
// 書け、締切以後に受け取った行・空のオッズ・2分と1分以外を拒むことを守る。外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";
import { NEAR_ODDS_TABLE } from "../lib/scrapeJobs/nearOddsHandlers.js";

// 番号は付け直しがあるので、名前で1つ探す
const DIR = new URL("../../docs/db-migration/", import.meta.url);
const FILES = readdirSync(DIR).filter((f) => /^\d{3}_race_odds_near\.sql$/.test(f));
assert.equal(FILES.length, 1, "docs/db-migration の *_race_odds_near.sql は1本");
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
/** 書き手の upsert と同じ列。上書きは列名 → 値 */
const put = (db, over = {}) => {
  const row = {
    race_id: "2027-01-02-01-01",
    minutes_before: 2,
    trifecta_all: '{"1-2-3": 0}',
    official_updated_at: "10:08",
    requested_at: "2027-01-02T10:08:00+09:00",
    captured_at: "2027-01-02T10:08:08+09:00",
    deadline_at: "2027-01-02T10:10:00+09:00",
    ...over,
  };
  const keys = Object.keys(row);
  return db.query(
    `INSERT INTO ${NEAR_ODDS_TABLE} (${keys.join(",")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(",")})
     ON CONFLICT (race_id, minutes_before) DO UPDATE SET trifecta_all = excluded.trifecta_all`,
    Object.values(row),
  );
};
const count = async (db) => (await db.query(`SELECT count(*)::int AS n FROM ${NEAR_ODDS_TABLE}`)).rows[0].n;

test("db-apply の検査で拒否が無く、2回当てて落ちず、RLS が有効でポリシーが無い", async () => {
  assert.deepEqual(inspectMigration(SQL).rejections, []);
  const db = await boot();
  await apply(db);
  const t = await db.query(
    "SELECT relrowsecurity, (SELECT count(*)::int FROM pg_policy WHERE polrelid = c.oid) AS policies FROM pg_class c WHERE relname = $1",
    [NEAR_ODDS_TABLE],
  );
  assert.deepEqual(t.rows, [{ relrowsecurity: true, policies: 0 }]);
});

test("service_role は書き手の upsert ができ、同じレースと分は1行のまま。時刻の無い更新時間も入る", async () => {
  const db = await boot();
  await db.exec("SET ROLE service_role");
  await put(db);
  await put(db, { trifecta_all: '{"1-2-3": 5}' });
  await put(db, { minutes_before: 1, official_updated_at: null });
  assert.equal(await count(db), 2);
});

test("締切以後の受け取り・順の逆・空や object でないオッズ・2分と1分以外・race_id の形を拒む", async () => {
  const db = await boot();
  for (const over of [
    { captured_at: "2027-01-02T10:10:00+09:00" },
    { requested_at: "2027-01-02T10:08:09+09:00" },
    { trifecta_all: "{}" },
    { trifecta_all: "[1]" },
    { minutes_before: 3 },
    { race_id: "2027-01-02-1-1" },
  ]) {
    await assert.rejects(put(db, over), (e) => e.code === "23514", JSON.stringify(over));
  }
  assert.equal(await count(db), 0);
});

test("anon・authenticated は読むことも書くこともできない", async () => {
  const db = await boot();
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`SET ROLE ${role}`);
    for (const sql of [
      `SELECT 1 FROM ${NEAR_ODDS_TABLE}`,
      `DELETE FROM ${NEAR_ODDS_TABLE}`,
      `UPDATE ${NEAR_ODDS_TABLE} SET minutes_before = 1`,
      `TRUNCATE ${NEAR_ODDS_TABLE}`,
    ]) {
      await assert.rejects(db.exec(sql), /permission denied/, `${role}: ${sql}`);
    }
    await assert.rejects(put(db), /permission denied/, `${role}: insert`);
    await db.exec("RESET ROLE");
  }
});
