// マイグレーション 248 が、outer_alert_live を anon に「画面の10列を読むことだけ」開け、ほかの列・書き込み・authenticated・article_ro は開けないことを守る（docs/design/outer-alert-live-screen/db-draft.md）
//   - 243 の後に当てる。2回当てても同じ。db-apply の検査で拒否が無い。248_*.sql はちょうど1本
//   - SQL の頭に書いた適用の前後の確認の値（0,0 と 10,f,f,f,f,f,t,1）、戻しの後に anon が0行・42501 になること
// 外部接続なし
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";

const DIR = new URL("../../docs/db-migration/", import.meta.url);
const named = (n) => readdirSync(DIR).filter((f) => f.startsWith(`${n}_`) && f.endsWith(".sql"));
const sqlOf = (n) => readFileSync(new URL(named(n)[0], DIR), "utf8");
const SQL = sqlOf(248);
const SCREEN = ["race_id", "race_date", "racer_ids", "p_win", "p_top2", "p_top3", "p_trifecta", "x_late", "wx_src", "live_model_version"];
const CLOSED = ["cond_top", "wx_observed_at", "morning_model_version", "computed_at"];
const DENIED = "42501";

// SQL の頭の注釈にある確認の文を、そのまま取り出して回す（文と期待の値がずれないようにする）
const checkOf = (from) => {
  const lines = SQL.slice(SQL.indexOf(from)).split("\n").slice(1);
  const body = lines.slice(0, lines.findIndex((l) => l === "--")).map((l) => l.replace(/^--/, ""));
  return body.join("\n");
};
const BEFORE = checkOf("-- 適用前の確認");
const AFTER = checkOf("-- 適用後の確認");

const db = new PGlite();
const value = async (sql) => Object.values((await db.query(sql)).rows[0])[0];
const as = async (role, sql) => {
  await db.exec(`SET ROLE ${role}`);
  try {
    return (await db.query(sql)).rows;
  } finally {
    await db.exec("RESET ROLE");
  }
};
const code = (role, sql) => as(role, sql).then(() => null, (e) => e.code);
let valueBefore;

before(async () => {
  await db.exec(
    [
      "CREATE ROLE anon",
      "CREATE ROLE authenticated",
      "CREATE ROLE article_ro",
      "CREATE ROLE service_role BYPASSRLS",
      "GRANT USAGE ON SCHEMA public TO anon, authenticated, article_ro, service_role",
      "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role",
      "CREATE TABLE public.outer_alert_predictions (race_id text PRIMARY KEY)",
    ].join("; "),
  );
  await db.exec(sqlOf(243));
  await db.exec(
    `INSERT INTO public.outer_alert_live (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_trifecta, x_late, wx_src, morning_model_version, live_model_version)
     VALUES ('2027-01-02-01-01', '2027-01-02', '{1,2,3,4,5,6}', array_fill(0.1, ARRAY[6]), array_fill(0.3, ARRAY[6]), array_fill(0.5, ARRAY[6]),
       array_fill(0.008, ARRAY[120]), '{"rows":[1,2,3,4,5,6]}', 'missing', 'm', 'live1')`,
  );
  valueBefore = await value(BEFORE);
  await db.exec(`BEGIN; ${SQL}; COMMIT`);
});

test("248_*.sql はちょうど1本で、db-apply の検査で拒否が無い", () => {
  assert.equal(named(248).length, 1);
  assert.deepEqual(inspectMigration(SQL).rejections, []);
});

test("適用の前は 0,0、後は 10,f,f,f,f,f,t,1 で、2回当てても同じ", async () => {
  assert.equal(valueBefore, "0,0");
  assert.equal(await value(AFTER), "10,f,f,f,f,f,t,1");
  await db.exec(`BEGIN; ${SQL}; COMMIT`);
  assert.equal(await value(AFTER), "10,f,f,f,f,f,t,1");
});

test("anon は画面の10列を読め、開けない列と書き込みは 42501", async () => {
  const rows = await as("anon", `SELECT ${SCREEN.join(", ")} FROM public.outer_alert_live WHERE race_date = '2027-01-02'`);
  assert.equal(rows.length, 1);
  for (const column of CLOSED) assert.equal(await code("anon", `SELECT ${column} FROM public.outer_alert_live`), DENIED, column);
  for (const sql of [
    "SELECT * FROM public.outer_alert_live",
    "INSERT INTO public.outer_alert_live (race_id) VALUES ('x')",
    "UPDATE public.outer_alert_live SET wx_src = 'missing'",
    "DELETE FROM public.outer_alert_live",
  ]) {
    assert.equal(await code("anon", sql), DENIED, sql);
  }
  for (const role of ["authenticated", "article_ro"]) {
    assert.equal(await code(role, "SELECT race_id FROM public.outer_alert_live"), DENIED, role);
  }
});

test("戻し: ポリシーを落とすと anon は0行、権限を外すと 42501", async () => {
  const revert = SQL.split("\n").filter((l) => /^--\s+(DROP POLICY|REVOKE)/.test(l)).map((l) => l.replace(/^--\s+/, ""));
  assert.equal(revert.length, 2);
  await db.exec(revert[0]);
  assert.deepEqual(await as("anon", "SELECT race_id FROM public.outer_alert_live"), []);
  await db.exec(revert[1]);
  assert.equal(await code("anon", "SELECT race_id FROM public.outer_alert_live"), DENIED);
});
