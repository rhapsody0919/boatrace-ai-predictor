// コメント順位（AI）の原文の表（マイグレーション 235）が、場の可否の show_raw の場だけを匿名に見せ、印・評価の列を持たず、書き換え・削除を DB で拒むことを守る。
// PGlite に 234・235 を当てて確かめる。外部接続なし。文は架空。設計 docs/design/comment-ashi-rank/db-draft.md の段1「原文の表」。
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";

const db = new PGlite();
const DIR = new URL("../../docs/db-migration/", import.meta.url);
const read = (n) => {
  const f = readdirSync(DIR).filter((x) => new RegExp(`^${n}_.+\\.sql$`).test(x));
  return { files: f, sql: readFileSync(new URL(f[0] ?? `${n}_missing.sql`, DIR), "utf8") };
};
const flags = read(234);
const raw = read(235);
const sha = (t) => createHash("sha256").update(t, "utf8").digest("hex");
const TOKU = "https://www.boatrace-tokuyama.jp/modules/yosou/syussou.php?day=20261213&race=1&if=1";
const MIKU = "https://www.boatrace-mikuni.jp/modules/yosou/group-syussou.php?day=20261214&race=1&if=1";
const ins = (v, racer, date, text, url) =>
  `INSERT INTO public.comment_rank_raw_comments (venue_code, racer_id, comment_date, text_sha256, comment_text, source_url) VALUES (${v}, ${racer}, '${date}', '${sha(text)}', '${text}', '${url}')`;

async function as(role, sql) {
  await db.exec(`SET ROLE ${role}`);
  try {
    return (await db.query(sql)).rows;
  } finally {
    await db.exec("RESET ROLE");
  }
}

before(async () => {
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;");
  // 本番の Supabase の既定の権限（postgres が作る表に3ロールの ALL）を再現する。無いと REVOKE ALL … service_role を消す変異が通る（審査 P2-1）
  await db.exec("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;");
  await db.exec(flags.sql);
  await db.exec(raw.sql);
  await db.exec(raw.sql); // 2回当てても失敗しない
  await as("service_role", ins(18, 4001, "2026-12-13", "架空の徳山の文", TOKU));
  await as("service_role", ins(10, 3001, "2026-12-13", "架空の三国の文", MIKU));
});

test("235: db-apply の検査で拒否が無く、ファイル自身の BEGIN〜COMMIT で当たる。関数を足さない", () => {
  assert.equal(raw.files.length, 1);
  const r = inspectMigration(raw.sql);
  assert.deepEqual(r.rejections, []);
  assert.equal(r.mode, "file-transaction");
  assert.doesNotMatch(raw.sql, /SECURITY DEFINER|CREATE (OR REPLACE )?FUNCTION/i);
});

test("235: 列は文と時刻の8列だけ（印・記者の評価の列が無い）", async () => {
  const cols = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'comment_rank_raw_comments' ORDER BY ordinal_position")).rows.map((r) => r.column_name);
  assert.deepEqual(cols, ["venue_code", "racer_id", "comment_date", "text_sha256", "comment_text", "source_url", "first_seen_at", "became_latest_at"]);
});

test("235: show_raw=false の場は匿名で0行、もう一方は読める。UPDATE で止めた場は再適用で戻らない", async () => {
  assert.equal((await as("anon", "SELECT 1 FROM public.comment_rank_raw_comments")).length, 2);
  await as("service_role", "UPDATE public.comment_rank_venue_flags SET show_raw = false WHERE venue_code = 10");
  await db.exec(flags.sql);
  await db.exec(raw.sql);
  for (const role of ["anon", "authenticated"]) {
    assert.deepEqual(await as(role, "SELECT venue_code FROM public.comment_rank_raw_comments"), [{ venue_code: 18 }], role);
  }
  await as("service_role", "UPDATE public.comment_rank_venue_flags SET show_raw = true WHERE venue_code = 10");
});

test("235: 匿名・ログインは書けない（INSERT・UPDATE・DELETE は権限エラー）", async () => {
  for (const sql of [ins(18, 4002, "2026-12-13", "x", TOKU), "UPDATE public.comment_rank_raw_comments SET became_latest_at = now()", "DELETE FROM public.comment_rank_raw_comments"]) {
    for (const role of ["anon", "authenticated"]) await assert.rejects(as(role, sql), /permission denied/, `${role}: ${sql}`);
  }
});

test("235: service_role は became_latest_at だけ書き換えられ、本文・初めて見た時刻の UPDATE と DELETE は権限エラー", async () => {
  await as("service_role", "UPDATE public.comment_rank_raw_comments SET became_latest_at = now() + interval '1 minute' WHERE racer_id = 4001");
  for (const sql of ["UPDATE public.comment_rank_raw_comments SET first_seen_at = now()", "UPDATE public.comment_rank_raw_comments SET comment_text = 'y'", "DELETE FROM public.comment_rank_raw_comments", "TRUNCATE public.comment_rank_raw_comments"]) {
    await assert.rejects(as("service_role", sql), /permission denied/, sql);
  }
});

test("235: 同じ鍵・同じ sha256 の2回目の挿入と、同じ鍵の同時刻の2版は弾く", async () => {
  await assert.rejects(as("service_role", ins(18, 4001, "2026-12-13", "架空の徳山の文", TOKU)), /duplicate key/);
  const two = `${ins(10, 3009, "2026-12-13", "版A", MIKU)}, (10, 3009, '2026-12-13', '${sha("版B")}', '版B', '${MIKU}')`;
  await assert.rejects(as("service_role", two), /duplicate key/);
});

test("235: sha256 と本文が合わない行・場とホストが合わない行・場の外は弾く", async () => {
  const bad = (sql) => assert.rejects(as("service_role", sql), /check constraint/, sql);
  await bad(`INSERT INTO public.comment_rank_raw_comments (venue_code, racer_id, comment_date, text_sha256, comment_text, source_url) VALUES (18, 4003, '2026-12-13', '${sha("別")}', '本文', '${TOKU}')`);
  await bad(ins(18, 4004, "2026-12-13", "架空", MIKU));
  await bad(ins(5, 4005, "2026-12-13", "架空", TOKU));
});

test("235: 234 の表は、このポリシーがあるうちは DROP できない（戻しは原文の表が先）", async () => {
  await assert.rejects(db.exec("DROP TABLE public.comment_rank_venue_flags"), /depend/);
});

test("235: 書き手の挿入（ON CONFLICT DO NOTHING＝ignore-duplicates）は UPDATE の権限なしで通り、既にある版は黙って飛ばす", async () => {
  const doNothing = `${ins(18, 4001, "2026-12-13", "架空の徳山の文", TOKU)}, (18, 4006, '2026-12-13', '${sha("新しい版")}', '新しい版', '${TOKU}') ON CONFLICT (venue_code, racer_id, comment_date, text_sha256) DO NOTHING`;
  await as("service_role", doNothing);
  const n = await as("service_role", "SELECT count(*)::int AS n FROM public.comment_rank_raw_comments WHERE venue_code = 18");
  assert.equal(n[0].n, 2);
  // 同じ鍵の2版を1要求で送ると、PK の指定に関わらず UNIQUE（同じ時刻）で要求ごと失敗する（書き手は鍵ごとに1件へまとめる契約）
  const two = `${ins(10, 3010, "2026-12-13", "版C", MIKU)}, (10, 3010, '2026-12-13', '${sha("版D")}', '版D', '${MIKU}') ON CONFLICT (venue_code, racer_id, comment_date, text_sha256) DO NOTHING`;
  await assert.rejects(as("service_role", two), /duplicate key/);
});
