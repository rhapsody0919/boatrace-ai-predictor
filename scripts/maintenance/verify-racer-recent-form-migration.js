// マイグレーション 239（racer_recent_form と compute_racer_recent_form）が、直近30走・その前365日の2連対を数え、欠場・結果なし・不成立を数えず、2回流しても落ちず、権限が service_role だけであることを守る
// 手元の PGlite（外部接続なし）
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";

const DIR = new URL("../../docs/db-migration/", import.meta.url);
const FILE = readdirSync(DIR).filter((f) => /^239_.+\.sql$/.test(f));
assert.equal(FILE.length, 1, "マイグレーション 239 が1つ見つからない");
const MIGRATION = readFileSync(new URL(FILE[0], DIR), "utf8");
const CALL = "SELECT * FROM compute_racer_recent_form(5000,5099,'2026-01-01','2026-12-01',30,365)";

async function setup() {
  const db = new PGlite();
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;");
  await db.exec(`CREATE TABLE race_facts(race_id TEXT PRIMARY KEY, race_date DATE NOT NULL, has_result BOOLEAN NOT NULL, race_status TEXT);
CREATE TABLE run_facts(race_id TEXT NOT NULL, boat_number SMALLINT NOT NULL, race_date DATE NOT NULL, racer_id INTEGER, racer_class TEXT, course SMALLINT, finish_mark TEXT, finish_rank SMALLINT, PRIMARY KEY(race_id, boat_number));`);
  await db.exec("GRANT SELECT ON race_facts, run_facts TO service_role");
  await db.exec(MIGRATION);
  await db.exec(MIGRATION); // 2回目で落ちない
  const run = async (id, rank, course, mark = null, hasResult = true, status = "normal") => {
    const d = id.slice(0, 10);
    await db.query("INSERT INTO race_facts VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING", [id, d, hasResult, status]);
    await db.query("INSERT INTO run_facts VALUES ($1,1,$2,5001,'A1',$3,$4,$5)", [id, d, course, mark, rank]);
  };
  // 40走（2026-10-01 から1日1走）。偶数番目が2連対、5の倍数番目が1コース
  for (let i = 0; i < 40; i++) {
    const day = new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10);
    await run(`${day}-01-01`, i % 2 === 0 ? 1 : 4, i % 5 === 0 ? 1 : 3);
  }
  await run("2026-11-20-01-02", 1, 1, "欠");
  await run("2026-11-21-01-03", 1, 1, null, false);
  await run("2026-11-22-01-04", 1, 1, null, true, "no_race");
  return db;
}

test("直近30走とその前365日の2連対を数え、欠場・結果なし・不成立は数えない", async () => {
  const db = await setup();
  await db.exec("SET ROLE service_role");
  const { rows } = await db.query(CALL);
  assert.equal(rows.length, 1);
  const r = rows[0];
  // 直近30走は i=10..39: 2連対は偶数番目の15、1コースは5の倍数番目の6。その前は i=0..9 の10走で2連対5
  assert.deepEqual(
    { id: r.racer_id, runs: Number(r.recent_runs), top2: Number(r.recent_top2), c1: Number(r.recent_course1), prev: Number(r.prev_runs), prevTop2: Number(r.prev_top2) },
    { id: 5001, runs: 30, top2: 15, c1: 6, prev: 10, prevTop2: 5 },
  );
  assert.equal(new Date(r.first_run_date).toISOString().slice(0, 10), "2026-10-01");
});

test("権限: anon・authenticated は関数を呼べず表は読むだけ、service_role は書ける", async () => {
  const db = await setup();
  const p = await db.query(`SELECT
    has_function_privilege('anon','compute_racer_recent_form(integer,integer,date,date,integer,integer)','EXECUTE') fa,
    has_function_privilege('authenticated','compute_racer_recent_form(integer,integer,date,date,integer,integer)','EXECUTE') fu,
    has_function_privilege('service_role','compute_racer_recent_form(integer,integer,date,date,integer,integer)','EXECUTE') fs,
    has_table_privilege('anon','racer_recent_form','SELECT') ts, has_table_privilege('anon','racer_recent_form','INSERT') ti,
    has_table_privilege('service_role','racer_recent_form','INSERT') tw`);
  assert.deepEqual(p.rows[0], { fa: false, fu: false, fs: true, ts: true, ti: false, tw: true });
});

test("239: db-apply の検査で拒否が無く、ファイル自身の BEGIN〜COMMIT で当たる", () => {
  const r = inspectMigration(MIGRATION);
  assert.deepEqual(r.rejections, []);
  assert.equal(r.mode, "file-transaction");
});
