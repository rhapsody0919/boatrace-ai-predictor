// マイグレーション 225（得点率一覧の表ごとの成績 racer_series_points_by_table）が、superuser でない役で2回当てられ、同じ選手の表の違う行を両方持て、範囲外の値を拒み、anon は読めるが書けないことを守る（docs/design/pointrank-multi-tables/db-draft.md §2）
//   - NOSUPERUSER の役で1つのトランザクションずつ2回当てて落ちない（冪等）
//   - 同じ (会場, 節, 選手) でも table_label が違えば2行入る。同じ table_label の重なりは拒まれ、upsert は1行のまま
//   - venue_code 0・25、空の table_label、table_order 0、next_race 13、next_series_day 10 は拒まれる
//   - RLS が有効で、anon・authenticated は SELECT できるが INSERT・DELETE は permission denied。service_role は書ける
//   - db-apply の検査（inspectMigration）で拒否が無い
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";
import { SERIES_POINTS_BY_TABLE_MIGRATION_SQL as SQL_225 } from "./verifyData/series-points-by-table-migration-file.js";

// 本番に似せた役。claude_ro は 166 の読み取りの役（225 が GRANT する）
const roleSetup = [
  "CREATE ROLE anon",
  "CREATE ROLE authenticated",
  "CREATE ROLE claude_ro BYPASSRLS", // 本番の claude_ro は BYPASSRLS
  "CREATE ROLE service_role BYPASSRLS",
  "CREATE ROLE migrator NOSUPERUSER",
  "GRANT CREATE, USAGE ON SCHEMA public TO migrator",
  "GRANT anon, authenticated, claude_ro, service_role TO migrator",
  "GRANT USAGE ON SCHEMA public TO anon, authenticated, claude_ro, service_role",
  // 076 より前の Supabase の既定（anon にも ALL）を再現し、REVOKE で外れることを見る
  "ALTER DEFAULT PRIVILEGES FOR ROLE migrator IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role",
];
const asMigrator = (db) => db.exec(["BEGIN", "SET LOCAL ROLE migrator", SQL_225, "COMMIT"].join(";\n"));
const COLS = "venue_code, meet_start_date, table_label, table_order, racer_id, rank, score_rate, next_race_1, next_series_day";
const ins = (db, v) => db.query(`INSERT INTO racer_series_points_by_table(${COLS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, v);
const base = (over = {}) => {
  const r = { venue: 24, meet: "2026-12-15", label: "トライアル２nd", order: 1, racer: 4320, rank: 1, rate: 8.5, nr: 12, nd: 3, ...over };
  return [r.venue, r.meet, r.label, r.order, r.racer, r.rank, r.rate, r.nr, r.nd];
};
const refused = (db, v) => ins(db, v).then(() => false, () => true);
async function tryAs(db, role, q) {
  await db.exec(`SET ROLE ${role}`);
  const out = await db.query(q).then((r) => ({ rows: r.rows }), (e) => ({ err: String(e.message) }));
  await db.exec("RESET ROLE");
  return out;
}

async function setup() {
  const db = new PGlite();
  await db.exec(roleSetup.join("; "));
  await asMigrator(db);
  return db;
}

test("db-apply の検査で拒否が無い", () => {
  assert.deepEqual(inspectMigration(SQL_225).rejections, []);
});

test("superuser でない役で2回当てて落ちない", async () => {
  const db = await setup();
  await asMigrator(db);
  const pk = await db.query(
    "SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey) WHERE i.indrelid = 'racer_series_points_by_table'::regclass AND i.indisprimary ORDER BY array_position(i.indkey, a.attnum)",
  );
  assert.deepEqual(pk.rows.map((r) => r.attname), ["venue_code", "meet_start_date", "table_label", "racer_id"]);
});

test("同じ選手でも表が違えば2行、同じ表の重なりは拒まれ、範囲外の値も拒まれる", async () => {
  const db = await setup();
  await ins(db, base());
  await ins(db, base({ label: "トライアル１st", order: 2, rank: 3 }));
  assert.ok(await refused(db, base({ rank: 5 })), "同じ表の重なり");
  const bad = {
    "venue 0": { venue: 0 },
    "venue 25": { venue: 25 },
    "空の表の名": { label: "" },
    "table_order 0": { label: "シリーズ戦", order: 0 },
    "next_race 13": { label: "シリーズ戦", nr: 13 },
    "next_series_day 10": { label: "シリーズ戦", nd: 10 },
  };
  for (const [name, over] of Object.entries(bad)) assert.ok(await refused(db, base({ racer: 5000, ...over })), name);
  const n = await db.query("SELECT count(*)::int AS n FROM racer_series_points_by_table");
  assert.equal(n.rows[0].n, 2);
});

test("anon・authenticated は読めるが書けない、service_role は upsert で書け1行のまま", async () => {
  const db = await setup();
  await ins(db, base());
  const rls = await db.query("SELECT relrowsecurity FROM pg_class WHERE relname = 'racer_series_points_by_table'");
  assert.equal(rls.rows[0].relrowsecurity, true);
  for (const role of ["anon", "authenticated", "claude_ro"]) {
    const sel = await tryAs(db, role, "SELECT racer_id FROM racer_series_points_by_table");
    assert.deepEqual(sel.rows, [{ racer_id: 4320 }], `${role} の SELECT`);
  }
  for (const role of ["anon", "authenticated"]) {
    for (const q of [`INSERT INTO racer_series_points_by_table(${COLS}) VALUES (1,'2026-01-01','x',1,1,1,1,1,1)`, "DELETE FROM racer_series_points_by_table"]) {
      const r = await tryAs(db, role, q);
      assert.match(r.err ?? "", /permission denied/, `${role}: ${q.slice(0, 6)}`);
    }
  }
  const up = (rank) =>
    tryAs(
      db,
      "service_role",
      `INSERT INTO racer_series_points_by_table(${COLS}) VALUES (24,'2026-12-15','トライアル２nd',1,4320,${rank},8.5,12,3) ON CONFLICT (venue_code, meet_start_date, table_label, racer_id) DO UPDATE SET rank = EXCLUDED.rank, scraped_at = now()`,
    );
  assert.equal((await up(2)).err, undefined);
  const rows = (await db.query("SELECT rank FROM racer_series_points_by_table")).rows;
  assert.deepEqual(rows, [{ rank: 2 }]);
});
