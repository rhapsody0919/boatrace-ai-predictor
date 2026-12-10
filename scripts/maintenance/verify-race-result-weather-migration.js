// マイグレーション 231（結果のページの気象の表 race_result_weather）が、superuser でない役で2回当てられ、全部 NULL の行・race_id と日付の食い違いを拒み、anon・authenticated は読めも書けもしないことを守る（docs/design/data-gaps/db-draft.md §3 M4）
//   - NOSUPERUSER の役で2回当てて落ちない（冪等）。db-apply の検査（inspectMigration）で拒否が無い。231_*.sql はちょうど1本で、置き場に大文字の拡張子の物が無い
//   - CHECK: 気象が全部 NULL の行・race_id の形の違い・race_id と race_date の食い違いが拒まれ、一部だけの行は通る（制約は PK 1・CHECK 3）
//   - 権限: RLS が有効で、anon・authenticated の SELECT・INSERT は permission denied。service_role は書き手の upsert（ON CONFLICT (race_id)）で書け1行のまま
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";

const DIR = new URL("../../docs/db-migration/", import.meta.url);
const FILES = readdirSync(DIR);
const FILE = FILES.filter((f) => /^231_.+\.sql$/.test(f));
const SQL = readFileSync(new URL(FILE[0] ?? "231_missing.sql", DIR), "utf8");

const ROLES = [
  "CREATE ROLE anon",
  "CREATE ROLE authenticated",
  "CREATE ROLE service_role BYPASSRLS",
  "CREATE ROLE owner231 NOSUPERUSER",
  "GRANT CREATE, USAGE ON SCHEMA public TO owner231",
  "GRANT anon, authenticated, service_role TO owner231",
  "GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role",
  // 076 より前の Supabase の既定（anon・authenticated にも ALL）を再現する。REVOKE で外れることを確かめる
  "ALTER DEFAULT PRIVILEGES FOR ROLE owner231 IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role",
].join("; ");
const apply = (db) => db.exec(["BEGIN", "SET LOCAL ROLE owner231", SQL, "COMMIT"].join(";\n"));
const fresh = async () => {
  const db = new PGlite();
  await db.exec(ROLES);
  await apply(db);
  return db;
};
const fails = (db, q, p = []) => db.query(q, p).then(() => null, (e) => String(e.message));
const INSERT = "INSERT INTO public.race_result_weather (race_id, race_date, weather, wind_direction, wind_speed, wave_height, temperature, water_temperature) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)";
const row = (o = {}) => {
  const r = { id: "2026-01-05-01-01", d: "2026-01-05", w: "晴", wd: "north", ws: 3, wh: 2, t: 8.5, wt: 12.1, ...o };
  return [r.id, r.d, r.w, r.wd, r.ws, r.wh, r.t, r.wt];
};

test("231_*.sql がちょうど1本で、置き場に大文字の拡張子の物が無い", () => {
  assert.deepEqual(FILE.length, 1, JSON.stringify(FILES.filter((f) => f.startsWith("231"))));
  // guard-weakening の注入（名前だけ違う無害なファイル Probe_X.MD）で落ちるための確かめ
  assert.deepEqual(FILES.filter((f) => /\.[^.]*[A-Z][^.]*$/.test(f)), []);
});

test("db-apply の検査で拒否が無く、superuser でない役で2回当てて落ちない", async () => {
  assert.deepEqual(inspectMigration(SQL).rejections, []);
  const db = await fresh();
  await apply(db);
  const c = await db.query("SELECT contype, count(*)::int AS n FROM pg_constraint WHERE conrelid = 'public.race_result_weather'::regclass AND contype IN ('c','p') GROUP BY 1 ORDER BY 1");
  assert.deepEqual(c.rows, [{ contype: "c", n: 3 }, { contype: "p", n: 1 }]);
  const rls = await db.query("SELECT relrowsecurity FROM pg_class WHERE oid = 'public.race_result_weather'::regclass");
  assert.deepEqual(rls.rows, [{ relrowsecurity: true }]);
});

test("CHECK: 全部 NULL・race_id の形・race_id と日付の食い違いを拒み、一部だけの行は通る", async () => {
  const db = await fresh();
  assert.equal(await fails(db, INSERT, row()), null);
  assert.equal(await fails(db, INSERT, row({ id: "2026-01-05-01-02", w: null, wd: null, ws: null, wh: null, t: 9, wt: null })), null, "気温だけの行");
  assert.equal(await fails(db, INSERT, row({ id: "2026-01-05-01-03", w: null, wd: null, ws: 0, wh: null, t: null, wt: null })), null, "風速0だけの行（0はNULLでない）");
  const bad = {
    "気象が全部 NULL": row({ id: "2026-01-05-01-04", w: null, wd: null, ws: null, wh: null, t: null, wt: null }),
    "race_id の形の違い": row({ id: "2026-1-5-1-1" }),
    "race_id と race_date の食い違い": row({ id: "2026-01-05-01-05", d: "2026-01-06" }),
    "race_date が NULL": row({ id: "2026-01-05-01-06", d: null }),
  };
  for (const [name, r] of Object.entries(bad)) assert.match(String(await fails(db, INSERT, r)), /check|violates|null value/i, name);
});

test("権限: anon・authenticated は読めも書けもせず、service_role は upsert で1行のまま", async () => {
  const db = await fresh();
  for (const role of ["anon", "authenticated"]) {
    for (const q of ["SELECT count(*) FROM public.race_result_weather", "INSERT INTO public.race_result_weather (race_id, race_date, weather) VALUES ('2026-01-05-02-01','2026-01-05','晴')"]) {
      await db.exec(`SET ROLE ${role}`);
      const err = await fails(db, q);
      await db.exec("RESET ROLE");
      assert.match(String(err), /permission denied/, `${role}: ${q}`);
    }
  }
  await db.exec("SET ROLE service_role");
  const up = (t) => fails(db, `INSERT INTO public.race_result_weather (race_id, race_date, temperature) VALUES ('2026-01-05-03-01','2026-01-05',${t}) ON CONFLICT (race_id) DO UPDATE SET temperature = EXCLUDED.temperature`);
  assert.equal(await up(5), null);
  assert.equal(await up(6), null);
  const r = await db.query("SELECT temperature::float AS t FROM public.race_result_weather WHERE race_id = '2026-01-05-03-01'");
  await db.exec("RESET ROLE");
  assert.deepEqual(r.rows, [{ t: 6 }]);
});
