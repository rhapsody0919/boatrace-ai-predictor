// マイグレーション 243（outer_alert_predictions.x_morning と表 outer_alert_live）が、superuser でない役で2回当てられ、配列の形・範囲・気象の出所を CHECK で守り、anon・authenticated に何も開けず service_role だけが書けることを守る（docs/design/outer-boats-alert/live-db-draft.md）
//   - 230 の後に当てる。NOSUPERUSER の役で2回当てて落ちない（冪等）。db-apply の検査（inspectMigration）で拒否が無い。243_*.sql はちょうど1本
//   - CHECK: 配列の長さ・p_trifecta の120要素・範囲の外・知らない wx_src・wx_src と wx_observed_at の不整合（両向き）・1R で missing でない行・x_late の行数・cond_top の件数・race_id と日付の不一致
//   - 権限: anon・authenticated は SELECT も INSERT もできない。service_role は INSERT でき、ON CONFLICT DO NOTHING で最初の値が残る
//   - 既存の outer_alert_predictions の行は x_morning が NULL のまま読める
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";

const DIR = new URL("../../docs/db-migration/", import.meta.url);
const FILES = readdirSync(DIR);
const pick = (n) => FILES.filter((f) => new RegExp(`^${n}_.+\\.sql$`).test(f));
const read = (n) => readFileSync(new URL(pick(n)[0] ?? `${n}_missing.sql`, DIR), "utf8");
const SQL230 = read(230);
const SQL = read(243);

const ROLE_LINES = [
  "CREATE ROLE anon",
  "CREATE ROLE authenticated",
  "CREATE ROLE service_role BYPASSRLS",
  "CREATE ROLE owner243 NOSUPERUSER",
  "GRANT CREATE, USAGE ON SCHEMA public TO owner243",
  "GRANT anon, authenticated, service_role TO owner243",
  "GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role",
  "ALTER DEFAULT PRIVILEGES FOR ROLE owner243 IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role",
];
// 230 の RPC が参照する表の最小の形
const STUBS = `
CREATE TABLE public.race_facts (race_id text PRIMARY KEY, venue_code int, race_number int, has_result boolean, field_gender text, finish_order int[]);
CREATE TABLE public.run_facts (race_id text, racer_id int, race_date date, boat_number int, course int, finish_rank int,
  is_flying boolean, is_late_start boolean, start_timing numeric, PRIMARY KEY (race_id, racer_id));`;
const run = (db, sql) => db.exec(["BEGIN", "SET LOCAL ROLE owner243", sql, "COMMIT"].join(";\n"));

let shared;
const boot = () => {
  shared ??= (async () => {
    const db = new PGlite();
    await db.exec(ROLE_LINES.join("; "));
    await db.exec(`SET ROLE owner243; ${STUBS}; RESET ROLE`);
    await run(db, SQL230);
    await db.exec(`INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_trifecta, p_top3_rookie, is_female_race, inputs, model_version)
      VALUES ('2026-12-10-01-05', '2026-12-10', '{1,2,3,4,5,6}', '{0.1,0.1,0.1,0.1,0.1,0.1}', '{0.3,0.3,0.3,0.3,0.3,0.3}', '{0.5,0.5,0.5,0.5,0.5,0.5}',
      '{${Array(120).fill("0.0083").join(",")}}', '{null,null,null,null,null,null}', false, '{}', 'old')`);
    await run(db, SQL);
    return db;
  })();
  return shared;
};
const throws = (p) => p.then(() => null, (e) => String(e.message));
/** CHECK 違反（23514）で落ちたら true。ほかの理由のエラーは true にしない */
const checkViolation = (p) => p.then(() => false, (e) => e.code === "23514");

const ROWS6 = JSON.stringify({ cols: ["ex"], rows: [[1], [2], [3], [4], [5], [6]] });
/** outer_alert_live に入れる行。上書きは列名 → SQL の式 */
const ins = (db, over = {}, role = null) => {
  const row = {
    race_id: "'2026-12-10-01-05'", race_date: "'2026-12-10'", racer_ids: "'{1,2,3,4,5,6}'",
    p_win: "'{0.1,0.1,0.1,0.1,0.1,0.5}'", p_top2: "'{0.3,0.3,0.3,0.3,0.3,0.5}'", p_top3: "'{0.5,0.5,0.5,0.5,0.5,0.5}'",
    p_trifecta: `'{${Array(120).fill("0.0083").join(",")}}'`, cond_top: "NULL", x_late: `'${ROWS6}'`,
    wx_src: "'prev_result'", wx_observed_at: "'2026-12-10T03:00:00Z'", morning_model_version: "'m'", live_model_version: "'l'", ...over,
  };
  const keys = Object.keys(row);
  const sql = `INSERT INTO public.outer_alert_live (${keys.join(",")}) VALUES (${keys.map((k) => row[k]).join(",")}) ON CONFLICT (race_id) DO NOTHING`;
  return role ? db.exec(`BEGIN; SET LOCAL ROLE ${role}; ${sql}; COMMIT`).catch(async (e) => { await db.exec("ROLLBACK"); throw e; }) : db.query(sql);
};

test("243_*.sql がちょうど1本で、db-apply の検査で拒否が無く、superuser でない役で2回当てて落ちない", async () => {
  assert.equal(pick(243).length, 1, JSON.stringify(FILES.filter((f) => f.startsWith("243"))));
  assert.deepEqual(inspectMigration(SQL).rejections, []);
  const db = await boot();
  await run(db, SQL);
  const r = await db.query(`SELECT c.relrowsecurity AS rls, (SELECT count(*)::int FROM pg_constraint WHERE conrelid = c.oid AND contype IN ('c','p')) AS n
    FROM pg_class c WHERE c.oid = 'public.outer_alert_live'::regclass`);
  assert.deepEqual(r.rows[0], { rls: true, n: 17 });
});

test("既存の outer_alert_predictions の行は x_morning が NULL のまま読め、230 の CHECK・ポリシーは変わらず、anon は x_morning を読める", async () => {
  const before = new PGlite();
  await before.exec(ROLE_LINES.join("; "));
  await before.exec(`SET ROLE owner243; ${STUBS}; RESET ROLE`);
  await run(before, SQL230);
  const shape = (d) => d.query(`SELECT (SELECT array_agg(pg_get_constraintdef(oid) ORDER BY 1) FROM pg_constraint WHERE conrelid = 'public.outer_alert_predictions'::regclass AND contype IN ('c','p')) AS c,
    (SELECT array_agg(policyname || ':' || cmd || ':' || array_to_string(roles, '/') ORDER BY 1) FROM pg_policies WHERE tablename = 'outer_alert_predictions') AS p`);
  const db = await boot();
  assert.deepEqual((await shape(db)).rows, (await shape(before)).rows);
  const r = await db.query(`SELECT model_version, x_morning FROM public.outer_alert_predictions WHERE race_id = '2026-12-10-01-05'`);
  assert.deepEqual(r.rows, [{ model_version: "old", x_morning: null }]);
  const g = await db.query(`SELECT has_column_privilege('anon', 'public.outer_alert_predictions', 'x_morning', 'select') AS s`);
  assert.deepEqual(g.rows[0], { s: true });
});

test("CHECK: 形・範囲・気象の出所・1R・x_late・cond_top・日付を守る", async () => {
  const db = await boot();
  assert.equal(await throws(ins(db, { race_id: "'2026-12-10-02-07'" })), null); // 正しい行は通る
  assert.equal(await throws(ins(db, { race_id: "'2026-12-10-02-01'", wx_src: "'missing'", wx_observed_at: "NULL" })), null); // 1R は missing
  const bad = {
    p_win5: { p_win: "'{0.1,0.1,0.1,0.1,0.1}'" },
    tri119: { p_trifecta: `'{${Array(119).fill("0.0083").join(",")}}'` },
    over1: { p_top2: "'{0.3,0.3,0.3,0.3,0.3,1.5}'" },
    nullEl: { p_top3: "'{0.5,0.5,0.5,0.5,0.5,null}'" },
    wxUnknown: { wx_src: "'radar'" },
    missingWithTime: { wx_src: "'missing'" },
    srcWithoutTime: { wx_observed_at: "NULL" },
    race1NotMissing: { race_id: "'2026-12-10-03-01'" },
    xLate5: { x_late: `'${JSON.stringify({ cols: ["ex"], rows: [[1], [2], [3], [4], [5]] })}'` },
    condTop4: { cond_top: "'[1,2,3,4]'" },
    dateMismatch: { race_date: "'2026-12-11'" },
    badRaceId: { race_id: "'2026-12-10-3-05'" },
    twoDim: { p_win: "'{{0.1,0.1,0.1},{0.1,0.1,0.1}}'" },
    lowerBound0: { p_win: "'[0:5]={0.1,0.1,0.1,0.1,0.1,0.1}'" },
    nanEl: { p_top3: "'{0.5,0.5,0.5,0.5,0.5,NaN}'" },
    condTopEmpty: { cond_top: "'[]'" },
    xLateNotArray: { x_late: `'${JSON.stringify({ cols: ["ex"], rows: {} })}'` },
  };
  for (const [name, over] of Object.entries(bad)) {
    const id = over.race_id ?? "'2026-12-10-04-05'";
    assert.equal(await checkViolation(ins(db, { race_id: id, ...over })), true, name);
  }
});

test("権限: anon・authenticated は読めず書けず、service_role は書けて2回目は最初の値が残る", async () => {
  const db = await boot();
  for (const role of ["anon", "authenticated"]) {
    const g = await db.query(`SELECT has_table_privilege('${role}', 'public.outer_alert_live', 'select') AS s, has_table_privilege('${role}', 'public.outer_alert_live', 'insert') AS i`);
    assert.deepEqual(g.rows[0], { s: false, i: false }, role);
    assert.notEqual(await throws(ins(db, { race_id: "'2026-12-10-05-05'" }, role)), null, role);
  }
  await ins(db, { race_id: "'2026-12-10-06-05'", live_model_version: "'first'" }, "service_role");
  await ins(db, { race_id: "'2026-12-10-06-05'", live_model_version: "'second'" }, "service_role");
  const r = await db.query(`SELECT live_model_version FROM public.outer_alert_live WHERE race_id = '2026-12-10-06-05'`);
  assert.deepEqual(r.rows, [{ live_model_version: "first" }]);
});
