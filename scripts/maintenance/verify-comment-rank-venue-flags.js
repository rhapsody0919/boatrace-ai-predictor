// コメント順位（AI）の場の可否の表（マイグレーション 234）が、匿名は読むだけ・書けず、2回当てても徳山・三国の2行のままであることを守る。
// PGlite に 234 を当てて確かめる。外部接続なし。設計 docs/design/comment-ashi-rank/db-draft.md の段1。
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";

const db = new PGlite();
const DIR = new URL("../../docs/db-migration/", import.meta.url);
const FILE = readdirSync(DIR).filter((f) => /^234_.+\.sql$/.test(f));
const migration = readFileSync(
  new URL(FILE[0] ?? "234_missing.sql", DIR),
  "utf8",
);

/** role を付けて1文を回し、行を返す */
async function as(role, sql) {
  await db.exec(`SET ROLE ${role}`);
  try {
    return (await db.query(sql)).rows;
  } finally {
    await db.exec("RESET ROLE");
  }
}

before(async () => {
  await db.exec(
    "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;",
  );
  await db.exec(migration);
  await db.exec(migration); // 2回当てても失敗せず、行も増えない
});

test("234: db-apply の検査で拒否が無く、ファイル自身の BEGIN〜COMMIT で当たる", () => {
  assert.equal(FILE.length, 1);
  const r = inspectMigration(migration);
  assert.deepEqual(r.rejections, []);
  assert.equal(r.mode, "file-transaction");
});

test("234: 徳山（18）・三国（10）の2行だけで、原文・順位ともに出す", async () => {
  const rows = await as(
    "anon",
    "SELECT venue_code, show_raw, show_rank FROM public.comment_rank_venue_flags ORDER BY venue_code",
  );
  assert.deepEqual(rows, [
    { venue_code: 10, show_raw: true, show_rank: true },
    { venue_code: 18, show_raw: true, show_rank: true },
  ]);
});

test("234: 匿名は書けない（INSERT・UPDATE・DELETE は権限エラー）", async () => {
  for (const sql of [
    "INSERT INTO public.comment_rank_venue_flags (venue_code) VALUES (1)",
    "UPDATE public.comment_rank_venue_flags SET show_rank = false",
    "DELETE FROM public.comment_rank_venue_flags",
  ]) {
    for (const role of ["anon", "authenticated"]) {
      await assert.rejects(as(role, sql), /permission denied/, `${role}: ${sql}`);
    }
  }
});

test("234: 止めるのは UPDATE の1行で、匿名の読みにすぐ効く。会場の番号の外は入らない", async () => {
  await as(
    "service_role",
    "UPDATE public.comment_rank_venue_flags SET show_rank = false WHERE venue_code = 18",
  );
  const rows = await as(
    "anon",
    "SELECT venue_code FROM public.comment_rank_venue_flags WHERE show_rank ORDER BY venue_code",
  );
  assert.deepEqual(rows, [{ venue_code: 10 }]);
  await db.exec(migration); // 止めた後にもう一度当てても true に戻らない
  const again = await as(
    "anon",
    "SELECT show_rank FROM public.comment_rank_venue_flags WHERE venue_code = 18",
  );
  assert.deepEqual(again, [{ show_rank: false }]);
  await assert.rejects(
    as("service_role", "INSERT INTO public.comment_rank_venue_flags (venue_code) VALUES (25)"),
    /check constraint/,
  );
});
