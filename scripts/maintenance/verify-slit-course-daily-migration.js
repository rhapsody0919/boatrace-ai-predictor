// マイグレーション 226（スリット隊形×コースの日ごとの前集計 slit_course_daily・印の表 slit_course_days・RPC get_slit_course_board）が、superuser でない役で2回当てられ、件数の矛盾を拒み、匿名は読めて RPC を呼べるが書けず、RPC が期間・級で正しく足して書きかけの日を数えないことを守る（docs/design/wt-all-venues-board/db-draft.md §2・§4）
//   - NOSUPERUSER の役で2回当てて落ちない（冪等）。db-apply の検査（inspectMigration）で拒否が無い
//   - first > top2・top3 > races・未知の form・未知の級・races_judged > races_total は拒まれる
//   - anon・authenticated は2つの表を SELECT でき、RPC を呼べるが、INSERT は permission denied
//   - RPC: 空の表は forms []、all の和、B級＝B1＋B2、A1 だけ、races_judged の和が all 行の和と合わない日を数えない（days_inconsistent）、
//     90日の窓の端（window_from の日は入り、その前の日は入らない）、p_class・p_days の不正は例外
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";
import { SLIT_COURSE_DAILY_MIGRATION_SQL as SQL_226 } from "./verifyData/slit-course-daily-migration-file.js";

// 本番に似せた役。076 より前の Supabase の既定（anon にも ALL）を再現し、REVOKE で外れることを見る
const ROLE_LINES = [
  "CREATE ROLE anon",
  "CREATE ROLE authenticated",
  "CREATE ROLE service_role BYPASSRLS",
  "CREATE ROLE owner226 NOSUPERUSER",
  "GRANT CREATE, USAGE ON SCHEMA public TO owner226",
  "GRANT anon, authenticated, service_role TO owner226",
  "GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role",
  "ALTER DEFAULT PRIVILEGES FOR ROLE owner226 IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role",
];
const apply226 = (db) => db.exec(["BEGIN", "SET LOCAL ROLE owner226", SQL_226, "COMMIT"].join(";\n"));
const boot = async () => {
  const db = new PGlite();
  await db.exec(ROLE_LINES.join("; "));
  await apply226(db);
  return db;
};

const DAILY_COLS = [
  "race_date", "boat1_class", "form", "races",
  ...[1, 2, 3, 4, 5, 6].map((c) => `first_c${c}`),
  ...[1, 2, 3, 4, 5, 6].map((c) => `top2_c${c}`),
  ...[1, 2, 3, 4, 5, 6].map((c) => `top3_c${c}`),
];
/** 1行を足す。first・top2・top3 は6コースの配列 */
const putDaily = (db, d, cls, form, races, first, top2 = first, top3 = top2) =>
  db.query(
    `INSERT INTO slit_course_daily(${DAILY_COLS.join(",")}) VALUES (${DAILY_COLS.map((_, i) => `$${i + 1}`).join(",")})`,
    [d, cls, form, races, ...first, ...top2, ...top3],
  );
const putDay = (db, d, venue, total, judged) =>
  db.query(
    "INSERT INTO slit_course_days(race_date, venue_code, races_total, races_judged, excluded, rule_version, computed_at) VALUES ($1,$2,$3,$4,'{}'::jsonb,1,now())",
    [d, venue, total, judged],
  );
const board = async (db, cls, days) =>
  (await db.query("SELECT public.get_slit_course_board($1, $2) AS b", [cls, days])).rows[0].b;
const throws = (p) => p.then(() => false, () => true);

test("db-apply の検査で拒否が無く、superuser でない役で2回当てて落ちない", async () => {
  assert.deepEqual(inspectMigration(SQL_226).rejections, []);
  const db = await boot();
  await apply226(db);
  const t = await db.query("SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('slit_course_daily','slit_course_days') ORDER BY 1");
  assert.deepEqual(t.rows, [
    { relname: "slit_course_daily", relrowsecurity: true },
    { relname: "slit_course_days", relrowsecurity: true },
  ]);
});

test("件数の矛盾・未知の form・未知の級・印の矛盾は拒まれる", async () => {
  const db = await boot();
  const ok = [5, 3, 1, 1, 0, 0];
  await putDaily(db, "2026-12-01", "A1", "all", 10, ok);
  assert.ok(await throws(putDaily(db, "2026-12-02", "A1", "all", 10, [5, 3, 1, 1, 0, 0], [4, 3, 1, 1, 0, 0])), "first > top2");
  assert.ok(await throws(putDaily(db, "2026-12-02", "A1", "all", 4, ok)), "top3 > races");
  assert.ok(await throws(putDaily(db, "2026-12-02", "A1", "zigzag", 10, ok)), "未知の form");
  assert.ok(await throws(putDaily(db, "2026-12-02", "C1", "all", 10, ok)), "未知の級");
  assert.ok(await throws(putDaily(db, "2026-12-01", "A1", "all", 10, ok)), "主キーの重なり");
  assert.ok(await throws(putDay(db, "2026-12-01", 1, 10, 11)), "races_judged > races_total");
  assert.ok(await throws(putDay(db, "2026-12-01", 25, 10, 10)), "venue 25");
});

test("anon・authenticated は読めて RPC を呼べるが、書けない", async () => {
  const db = await boot();
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`SET ROLE ${role}`);
    const sel = await db.query("SELECT count(*)::int AS n FROM slit_course_daily").then((r) => r.rows[0].n, (e) => String(e.message));
    const rpc = await db.query("SELECT public.get_slit_course_board('all', 90) AS b").then((r) => r.rows[0].b.forms, (e) => String(e.message));
    const ins = await db
      .query("INSERT INTO slit_course_days(race_date, venue_code, races_total, races_judged, excluded, rule_version, computed_at) VALUES ('2026-12-01',1,1,1,'{}',1,now())")
      .then(() => "inserted", (e) => String(e.message));
    const insDaily = await putDaily(db, "2026-12-01", "A1", "all", 1, [0, 0, 0, 0, 0, 0]).then(() => "inserted", (e) => String(e.message));
    await db.exec("RESET ROLE");
    assert.match(insDaily, /permission denied/, `${role} の INSERT（daily）`);
    assert.equal(sel, 0, `${role} の SELECT`);
    assert.deepEqual(rpc, [], `${role} の RPC（空の表は forms []）`);
    assert.match(ins, /permission denied/, `${role} の INSERT`);
  }
});

test("RPC: 期間・級で足し、書きかけの日を数えず、不正な引数は例外", async () => {
  const db = await boot();
  // 12/01: 会場1・2の印が合う（judged 6+4 ＝ all の和 10）
  await putDay(db, "2026-12-01", 1, 6, 6);
  await putDay(db, "2026-12-01", 2, 4, 4);
  await putDaily(db, "2026-12-01", "A1", "all", 6, [4, 1, 1, 0, 0, 0], [5, 3, 2, 1, 1, 0], [6, 4, 3, 2, 2, 1]);
  await putDaily(db, "2026-12-01", "B1", "all", 3, [1, 1, 0, 1, 0, 0]);
  await putDaily(db, "2026-12-01", "B2", "all", 1, [0, 1, 0, 0, 0, 0]);
  await putDaily(db, "2026-12-01", "A1", "d2", 2, [1, 0, 1, 0, 0, 0]);
  // 12/02: 書きかけ（印の和 5、all 行の和 3）→ 数えない
  await putDay(db, "2026-12-02", 1, 5, 5);
  await putDaily(db, "2026-12-02", "A1", "all", 3, [3, 0, 0, 0, 0, 0]);
  // 9/03: 12/02 から 90日の窓（9/04〜12/02）の外。全期間には入る
  await putDay(db, "2026-09-03", 1, 2, 2);
  await putDaily(db, "2026-09-03", "A1", "all", 2, [2, 0, 0, 0, 0, 0]);
  // 9/04: 窓の初日。入る
  await putDay(db, "2026-09-04", 1, 1, 1);
  await putDaily(db, "2026-09-04", "B1", "all", 1, [0, 0, 1, 0, 0, 0]);

  const all90 = await board(db, "all", 90);
  assert.equal(all90.window_from, "2026-09-04");
  assert.equal(all90.window_to, "2026-12-02");
  assert.equal(all90.days_expected, 90);
  assert.equal(all90.days_counted, 2, "12/01 と 9/04。12/02 は書きかけ");
  assert.equal(all90.days_inconsistent, 1);
  assert.equal(all90.venue_days, 3, "12/01 の2会場＋9/04 の1会場");
  const allForm = all90.forms.find((f) => f.form === "all");
  assert.equal(allForm.races, 11, "6＋3＋1＋1");
  assert.deepEqual(allForm.first, [5, 3, 2, 1, 0, 0]);
  assert.deepEqual(all90.forms.find((f) => f.form === "d2").first, [1, 0, 1, 0, 0, 0]);

  const b90 = await board(db, "B", 90);
  assert.deepEqual(b90.forms.find((f) => f.form === "all").first, [1, 2, 1, 1, 0, 0], "B級＝B1＋B2");
  const a1 = await board(db, "A1", 90);
  assert.deepEqual(a1.forms.find((f) => f.form === "all").top3, [6, 4, 3, 2, 2, 1]);
  const allTime = await board(db, "all", null);
  assert.equal(allTime.window_from, "2026-09-03");
  assert.equal(allTime.forms.find((f) => f.form === "all").races, 13, "全期間は 9/03 の2も入る");

  assert.ok(await throws(board(db, "B1", 90)), "p_class B1 は不正");
  assert.ok(await throws(board(db, "all", 30)), "p_days 30 は不正");
});
