// マイグレーション 228（GA4 のイベントの日別 growth_ga4_events_daily）が、superuser でない役で2回当てられ、範囲外の値を拒み、anon・authenticated は読めも書けもせず、claude_ro は読めて service_role は書けることを守る（docs/design/ga4-events-daily/db-draft.md）
//   - db-apply の検査（inspectMigration）で拒否が無い
//   - NOSUPERUSER の役で2回当てて落ちない（冪等）。主キーは (date, key, dims)
//   - key の大文字・空の dims・負の event_count・NULL の subject_to_thresholding は拒まれる。同じ主キーの重なりも拒まれる
//   - RLS が有効で、anon・authenticated は SELECT も INSERT も permission denied。claude_ro は SELECT でき、service_role は INSERT できる
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";
import { GA4_EVENTS_DAILY_MIGRATION_SQL as SQL_228 } from "./verifyData/ga4-events-daily-migration-file.js";

// 本番に似せた役。076 より前の Supabase の既定（anon にも ALL）を再現し、REVOKE で外れることを見る
const roleSetup = [
  "CREATE ROLE anon",
  "CREATE ROLE authenticated",
  "CREATE ROLE claude_ro BYPASSRLS",
  "CREATE ROLE service_role BYPASSRLS",
  "CREATE ROLE migrator NOSUPERUSER",
  "GRANT CREATE, USAGE ON SCHEMA public TO migrator",
  "GRANT anon, authenticated, claude_ro, service_role TO migrator",
  "GRANT USAGE ON SCHEMA public TO anon, authenticated, claude_ro, service_role",
  "ALTER DEFAULT PRIVILEGES FOR ROLE migrator IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role",
];
// 228 は自分で BEGIN・COMMIT を持つので、役だけ替えて当てる
const asMigrator = async (db) => {
  await db.exec("SET ROLE migrator");
  await db.exec(SQL_228);
  await db.exec("RESET ROLE");
};
const COLS = "date, key, dims, event_count, total_users, subject_to_thresholding, other_row_loss, fetched_at";
const row = (o = {}) => {
  const r = { date: "2026-12-06", key: "return_card_view", dims: "(total)", count: 12, users: 9, thr: false, loss: false, ...o };
  return [r.date, r.key, r.dims, r.count, r.users, r.thr, r.loss, "2026-12-07T01:00:00Z"];
};
const ins = (db, v) => db.query(`INSERT INTO growth_ga4_events_daily(${COLS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, v);
const refused = (db, v) => ins(db, v).then(() => false, () => true);
async function as(db, role, q, v) {
  await db.exec(`SET ROLE ${role}`);
  const out = await db.query(q, v).then((r) => ({ rows: r.rows }), (e) => ({ err: String(e.message) }));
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
  assert.deepEqual(inspectMigration(SQL_228).rejections, []);
});

test("superuser でない役で2回当てて落ちず、主キーは (date, key, dims)", async () => {
  const db = await setup();
  await asMigrator(db);
  const pk = await db.query(
    "SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey) WHERE i.indrelid = 'growth_ga4_events_daily'::regclass AND i.indisprimary ORDER BY array_position(i.indkey, a.attnum)",
  );
  assert.deepEqual(pk.rows.map((r) => r.attname), ["date", "key", "dims"]);
  const rls = await db.query("SELECT relrowsecurity FROM pg_class WHERE relname = 'growth_ga4_events_daily'");
  assert.equal(rls.rows[0].relrowsecurity, true);
});

test("範囲外の値と主キーの重なりは拒まれる", async () => {
  const db = await setup();
  await ins(db, row());
  await ins(db, row({ dims: "customEvent:fav_entry=return_card" }));
  assert.ok(await refused(db, row()), "主キーの重なり");
  assert.ok(await refused(db, row({ key: "Return_Card" })), "key の大文字");
  assert.ok(await refused(db, row({ dims: "" })), "空の dims");
  assert.ok(await refused(db, row({ dims: "x".repeat(1001) })), "1000字を超える dims");
  assert.ok(await refused(db, row({ date: "2026-12-05", count: -1 })), "負の event_count");
  assert.ok(await refused(db, row({ date: "2026-12-05", users: -1 })), "負の total_users");
  assert.ok(await refused(db, row({ date: "2026-12-05", thr: null })), "NULL の subject_to_thresholding");
  assert.ok(!(await refused(db, row({ date: "2026-12-05", users: null }))), "total_users は NULL を許す");
});

test("anon・authenticated は読めも書けもせず、claude_ro は読め、service_role は書ける", async () => {
  const db = await setup();
  for (const role of ["anon", "authenticated"]) {
    const sel = await as(db, role, "SELECT count(*) FROM growth_ga4_events_daily");
    assert.match(sel.err ?? "", /permission denied/, `${role} の SELECT`);
    const put = await as(db, role, `INSERT INTO growth_ga4_events_daily(${COLS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, row());
    assert.match(put.err ?? "", /permission denied/, `${role} の INSERT`);
  }
  const ro = await as(db, "claude_ro", "SELECT count(*)::int AS n FROM growth_ga4_events_daily");
  assert.equal(ro.rows?.[0]?.n, 0, "claude_ro の SELECT");
  const roPut = await as(db, "claude_ro", `INSERT INTO growth_ga4_events_daily(${COLS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, row());
  assert.match(roPut.err ?? "", /permission denied/, "claude_ro は書けない");
  const sr = await as(db, "service_role", `INSERT INTO growth_ga4_events_daily(${COLS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, row());
  assert.equal(sr.err, undefined, "service_role の INSERT");
});
