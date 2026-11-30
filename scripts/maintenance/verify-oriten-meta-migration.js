// マイグレーション 216（kb_archive_extra の元の情報の3列）が、行の入った 212 の表に当たり、過去分のジョブの作るレースの行を通し、艇の行の元の情報を拒むことを守る
// - db-apply の検査（inspectMigration）で拒否が無く、1トランザクションで当たる
// - 212 の形（withMeta なし）の行が入った表に当てても、既存の行は残り3列は NULL。後から古い形の行も入る
// - 3列と CHECK kb_archive_extra_meta_race_row ができ、buildKbExtraRows(withMeta) のレースの行と艇の行がそのまま入る
// - 艇の行（boat_number<>0）に3列のどれか1つでも入れると CHECK で落ちる
// - anon・authenticated は kb_archive_extra を読めないまま
// 外部接続なし
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";
import { buildKbExtraRows } from "../lib/boatcast/oritenBackfillPlan.js";
import { parseOritenText } from "../lib/boatcast/oritenParser.js";
import { THREE } from "./verifyData/oriten-backfill-fixtures.js";
import { RACE_FACTS_MIGRATION_SQL } from "./verifyData/race-facts-migration-files.js";

const MIGRATION_FILE = "216_kb_archive_extra_source_meta.sql";
const SQL = fs.readFileSync(new URL(`../../docs/db-migration/${MIGRATION_FILE}`, import.meta.url), "utf8");
const NOW = "2026-11-30T15:00:00.000Z";
const KB_LAST_DATE = "2025-12-02";
const rowsOf = (raceId, withMeta) =>
  buildKbExtraRows(parseOritenText(THREE), { raceId, fetchedAt: NOW, kbLastDate: KB_LAST_DATE, withMeta, lastModified: withMeta ? NOW : undefined });

let db;
async function insert(row) {
  const cols = Object.keys(row);
  await db.query(
    `INSERT INTO public.kb_archive_extra (${cols.join(",")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")})`,
    cols.map((c) => row[c]),
  );
}

before(async () => {
  db = await PGlite.create();
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;");
  await db.exec(`BEGIN; ${RACE_FACTS_MIGRATION_SQL}; COMMIT;`);
  const old = rowsOf("2025-06-14-24-01", false);
  for (const row of [old.race, ...old.boats]) await insert(row);
  await db.exec(`BEGIN; ${SQL}; COMMIT;`);
});

test("db-apply の検査で拒否が無い", () => {
  const r = inspectMigration(SQL);
  assert.deepEqual(r.rejections, []);
  assert.equal(r.mode, "single-transaction");
});

test("既存の行は残り3列は NULL、3列と CHECK ができる", async () => {
  const kept = await db.query(
    `SELECT count(*)::int AS n, count(source_last_modified)::int AS a, count(content_hash)::int AS b, count(parser_version)::int AS c
       FROM public.kb_archive_extra WHERE race_id='2025-06-14-24-01'`,
  );
  assert.ok(kept.rows[0].n > 1);
  assert.deepEqual({ ...kept.rows[0], n: 0 }, { n: 0, a: 0, b: 0, c: 0 });
  const cols = await db.query(
    `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='kb_archive_extra'
       AND column_name IN ('source_last_modified','content_hash','parser_version') ORDER BY column_name`,
  );
  assert.deepEqual(cols.rows.map((r) => r.column_name), ["content_hash", "parser_version", "source_last_modified"]);
  const con = await db.query(`SELECT 1 FROM pg_constraint WHERE conname='kb_archive_extra_meta_race_row'`);
  assert.equal(con.rows.length, 1);
});

test("新しい形と古い形の行が入り、艇の行の元の情報は1列ずつ拒む", async () => {
  const meta = rowsOf("2025-06-14-24-03", true);
  for (const row of [meta.race, ...meta.boats]) await insert(row);
  const old = rowsOf("2025-06-14-24-05", false);
  for (const row of [old.race, ...old.boats]) await insert(row);
  const bad = { source_last_modified: NOW, content_hash: "x".repeat(64), parser_version: "boatcast-oriten-1" };
  for (const [i, [col, val]] of Object.entries(bad).entries()) {
    const boat = { ...meta.boats[0], race_id: `2025-06-14-24-1${i}`, [col]: val };
    await assert.rejects(() => insert(boat), /kb_archive_extra_meta_race_row/, col);
  }
});

test("anon・authenticated は読めないまま", async () => {
  const r = await db.query(
    `SELECT has_table_privilege('anon','public.kb_archive_extra','select') AS a, has_table_privilege('authenticated','public.kb_archive_extra','select') AS b`,
  );
  assert.deepEqual(r.rows[0], { a: false, b: false });
});
