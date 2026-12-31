// 朝の AI 予想の集計 RPC outer_alert_racer_history が、最後に当たった定義でも、230 からあるキー・値・権限・属性を保ち、st_all に本人のコース別の回数（fin_n・w1・t3）を正しく返すことを守る
//   - 230 と、同じ関数を作り直す後のマイグレーションを番号の順に全部当てた形を見る（後の CREATE OR REPLACE が古い本体を写してキーを消しても落ちる）
//   - superuser でない役で2回当てて落ちない。戻し（230 の関数の部分を当て直す）で 230 の返りに戻り、列 own_morning は残る
// 外部接続なし
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";

const DIR = new URL("../../docs/db-migration/", import.meta.url);
const FILES = readdirSync(DIR).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort();
const read = (f) => readFileSync(new URL(f, DIR), "utf8");
const [OWN, ...others] = FILES.filter((f) => f.startsWith("245_"));
assert.deepEqual(others, [], "245 は1本だけ");
const DEFINES = /CREATE\s+(OR\s+REPLACE\s+)?FUNCTION\s+(public\.)?outer_alert_racer_history\s*\(/i;
const base = read(FILES.find((f) => f.startsWith("230_")));
const later = FILES.filter((f) => f > "231" && (f === OWN || DEFINES.test(read(f)))).map(read);
/** 戻し: 230 の関数の部分（CREATE から GRANT まで）をそのまま当て直す */
const DOWN = `SET LOCAL lock_timeout = '3s';\n${base.match(/CREATE OR REPLACE FUNCTION public\.outer_alert_racer_history\([\s\S]*?GRANT EXECUTE ON FUNCTION public\.outer_alert_racer_history\([^)]*\) TO service_role;/)[0]}`;

const ROLES = `CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE ROLE own1 NOSUPERUSER;
GRANT CREATE, USAGE ON SCHEMA public TO own1; GRANT anon, authenticated, service_role TO own1; GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;`;
const STUBS = `CREATE TABLE public.race_facts (race_id text PRIMARY KEY, venue_code int, race_number int, has_result boolean, field_gender text, finish_order int[]);
CREATE TABLE public.run_facts (race_id text, racer_id int, race_date date, boat_number int, course int, finish_rank int, is_flying boolean, is_late_start boolean, start_timing numeric, PRIMARY KEY (race_id, racer_id));`;
// race_id, 会場, R, 結果, 性別, 着順, 選手, 艇, コース, 着, F, ST
const RUNS = [
  ["2024-12-05-02-01", 2, 1, true, "male", [1, 2, 3, 4, 5, 6], 3000, 1, 1, 1, false, 0.1],
  ["2024-12-06-02-01", 2, 1, true, "male", [2, 1, 3, 4, 5, 6], 3000, 1, 1, 2, false, 0.12],
  ["2024-12-07-02-01", 2, 1, true, "male", [2, 3, 4, 1, 5, 6], 3000, 1, 1, 4, false, 0.14],
  ["2024-12-08-02-01", 2, 1, true, "male", [2, 3, 4, 5, 6], 3000, 1, 1, null, true, -0.01], // F。着が無いので走った数に入れない
  ["2024-12-09-02-01", 2, 1, true, "male", [2, 3, 1, 4, 5, 6], 3000, 1, 2, 3, false, 0.2], // 2コース
  ["2026-12-07-02-01", 2, 1, true, "male", [1, 2, 3, 4, 5, 6], 3000, 1, 1, 1, false, 0.1],
  ["2026-12-08-01-02", 1, 2, false, "male", null, 3000, 4, 4, null, false, null], // 結果なし
  ["2026-12-09-01-01", 1, 1, true, "male", [1, 2, 3, 4, 5, 6], 3000, 1, 1, 1, false, 0.09], // 当日
  ["2026-11-05-01-01", 1, 1, true, "female", [3, 1, 2, 4, 5, 6], 5100, 3, 3, 1, false, 0.15],
  ["2026-12-05-02-03", 2, 3, true, "female", [1, 5, 2, 3, 4, 6], 5100, 5, 5, 2, false, 0.18],
];
const db = new PGlite();
const apply = (sql) => db.exec(["BEGIN", "SET LOCAL ROLE own1", sql, "COMMIT"].join(";\n"));
const call = async () => (await db.query("SELECT public.outer_alert_racer_history(ARRAY[3000,5100], DATE '2026-12-09', 5069) AS v")).rows[0].v;
const attrs = async () => (await db.query(`SELECT prosecdef, provolatile::text AS provolatile, proconfig, proacl::text AS proacl, prorettype::regtype::text AS ret FROM pg_proc WHERE proname = 'outer_alert_racer_history'`)).rows;
let v230, a230, vNow, aNow;

before(async () => {
  await db.exec(ROLES);
  await db.exec(`SET ROLE own1; ${STUBS} RESET ROLE`);
  await apply(base);
  for (const [rid, v, rn, hr, g, fo, racer, boat, course, rank, f, st] of RUNS) {
    await db.query("INSERT INTO public.race_facts VALUES ($1,$2,$3,$4,$5,$6)", [rid, v, rn, hr, g, fo]);
    await db.query("INSERT INTO public.run_facts VALUES ($1,$2,$3,$4,$5,$6,$7,false,$8)", [rid, racer, rid.slice(0, 10), boat, course, rank, f, st]);
  }
  [v230, a230] = [await call(), await attrs()];
  for (const sql of later) await apply(sql);
  for (const sql of later) await apply(sql); // 2回目
  [vNow, aNow] = [await call(), await attrs()];
});

test("db-apply の検査で拒否が無い（当てる物・戻し）", () => {
  for (const sql of [...later, DOWN]) assert.deepEqual(inspectMigration(sql).rejections, []);
});

test("230 からあるキーと値が1つも変わらない", () => {
  assert.deepEqual(Object.keys(vNow).sort(), Object.keys(v230).sort());
  const strip = (v) => ({ ...v, st_all: v.st_all.map((r) => Object.fromEntries(Object.keys(v230.st_all[0]).map((k) => [k, r[k]]))) });
  assert.deepEqual(strip(vNow), v230);
});

test("st_all の回数: 月×コースごとに、着のついた走・1着・3着内。F・結果なし・当日は数えない", () => {
  const pick = vNow.st_all.map(({ r, m, c, fin_n, w1, t3 }) => [r, m, c, fin_n, w1, t3]);
  assert.deepEqual(pick, [
    [3000, "2024-12", 1, 3, 1, 2], [3000, "2024-12", 2, 1, 0, 1], [3000, "2026-12", 1, 1, 1, 1],
    [5100, "2026-11", 3, 1, 1, 1], [5100, "2026-12", 5, 1, 0, 1],
  ]);
  // 直近12か月の分は、前からある course の回数と同じ
  for (const c of vNow.course.filter((x) => x.c !== null)) {
    const s = vNow.st_all.find((x) => x.r === c.r && x.m === c.m && x.c === c.c);
    assert.deepEqual([s.fin_n, s.w1, s.t3], [c.n, c.w1, c.t3]);
  }
});

test("関数の属性（STABLE・INVOKER・search_path・返りの型）と権限が 230 と同じ", async () => {
  assert.equal(aNow.length, 1, "引数の違う同名の関数が増えていない");
  assert.deepEqual(aNow, a230);
  assert.deepEqual([aNow[0].prosecdef, aNow[0].provolatile, aNow[0].proconfig], [false, "s", ["search_path=public, pg_temp"]]);
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`SET ROLE ${role}`);
    await assert.rejects(call(), /permission denied/);
    await db.exec("RESET ROLE");
  }
});

test("列 own_morning は NULL 可の jsonb で、前からある行は NULL のまま", async () => {
  const c = await db.query("SELECT data_type, is_nullable, column_default FROM information_schema.columns WHERE table_name = 'outer_alert_predictions' AND column_name = 'own_morning'");
  assert.deepEqual(c.rows, [{ data_type: "jsonb", is_nullable: "YES", column_default: null }]);
});

test("戻し: 230 の返り・属性に戻り、列は残る。もう一度当てられる", async () => {
  await apply(DOWN);
  assert.deepEqual(await call(), v230);
  assert.deepEqual(await attrs(), a230);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE column_name = 'own_morning'")).rows[0].n, 1);
  for (const sql of later) await apply(sql);
  assert.deepEqual(await call(), vNow);
});
