// マイグレーション 240（racer_st_ranking に f_count・f_count_date を足し、最新の出走表の F 数を返す compute_racer_latest_f を作る）が、
// 最新の race_id の行を選び、f_count が NULL の行を飛ばし、期の始めより前の行を返さず、2回流しても落ちず、権限が service_role だけであることを守る
// 手元の PGlite（外部接続なし）。racer_st_ranking の表は 235 のファイルから切り出して使う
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
const m235 = read("235");
const m240 = read("240");
const TABLE = m235.match(/CREATE TABLE IF NOT EXISTS public\.racer_st_ranking \(.*?\n\);\n/s);
assert.ok(TABLE, "235 から racer_st_ranking の表を切り出せない");
const CALL = "SELECT * FROM compute_racer_latest_f(6000, 6099, DATE '2026-11-01') ORDER BY racer_id";

async function setup() {
  const db = new PGlite();
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;");
  await db.exec(TABLE[0]);
  await db.exec("CREATE TABLE race_entries(race_id TEXT NOT NULL, boat_number SMALLINT NOT NULL, racer_id INTEGER, f_count SMALLINT, PRIMARY KEY(race_id, boat_number))");
  await db.exec("GRANT SELECT ON race_entries TO service_role");
  await db.exec(m240);
  await db.exec(m240); // 2回目で落ちない
  const entry = (id, racer, f) => db.query("INSERT INTO race_entries VALUES ($1,1,$2,$3)", [id, racer, f]);
  // 6001: 期の中で F0 → F1（最新は 12/10 の F1）。同じ日の別の会場は race_id の後ろで決まる
  await entry("2026-11-05-02-01", 6001, 0);
  await entry("2026-12-10-03-04", 6001, 1);
  await entry("2026-12-10-01-02", 6001, 0);
  // 6002: 最新の行の f_count が NULL（取れなかった）。1つ前の値を返す
  await entry("2026-11-20-01-01", 6002, 2);
  await entry("2026-12-12-01-01", 6002, null);
  // 6003: 期の始めより前の行しか無い。6004: 帯の外
  await entry("2026-10-31-01-01", 6003, 1);
  await entry("2026-12-01-01-01", 7000, 1);
  return db;
}

test("選手ごとに race_id が最大の f_count の行を返し、NULL の行・期の始めより前の行は返さない", async () => {
  const db = await setup();
  await db.exec("SET ROLE service_role");
  const { rows } = await db.query(CALL);
  assert.deepEqual(
    rows.map((r) => ({ id: r.racer_id, f: r.f_count, d: new Date(r.f_count_date).toISOString().slice(0, 10) })),
    [
      { id: 6001, f: 1, d: "2026-12-10" },
      { id: 6002, f: 2, d: "2026-11-20" },
    ],
  );
});

test("2回流しても落ちず、既存の行の値は変わらず、足した2列は NULL で始まる", async () => {
  const db = await setup();
  await db.exec(`INSERT INTO racer_st_ranking (racer_id, racer_class, window_runs, ranked_runs, top_count, rank_sum, st_sum, st_sumsq, rel_sum, rel_sumsq, rel_runs, course1_runs, window_start, window_end, window_size, rule_version, last_updated)
    VALUES (6001,'A1',90,90,10,200,13.5,2.1,0.5,0.1,90,20,'2026-06-01','2026-12-01',90,1,'2026-12-18')`);
  await db.exec(m240);
  const { rows } = await db.query("SELECT racer_id, window_runs, f_count, f_count_date FROM racer_st_ranking");
  assert.deepEqual(rows, [{ racer_id: 6001, window_runs: 90, f_count: null, f_count_date: null }]);
});

test("権限: anon・authenticated は関数を呼べず、service_role だけが呼べる", async () => {
  const db = await setup();
  const p = await db.query(`SELECT
    has_function_privilege('anon','compute_racer_latest_f(integer,integer,date)','EXECUTE') fa,
    has_function_privilege('authenticated','compute_racer_latest_f(integer,integer,date)','EXECUTE') fu,
    has_function_privilege('service_role','compute_racer_latest_f(integer,integer,date)','EXECUTE') fs`);
  assert.deepEqual(p.rows[0], { fa: false, fu: false, fs: true });
});

test("240: db-apply の検査で拒否が無く、ファイル自身の BEGIN〜COMMIT で当たる", () => {
  const r = inspectMigration(m240);
  assert.deepEqual(r.rejections, []);
  assert.equal(r.mode, "file-transaction");
});
