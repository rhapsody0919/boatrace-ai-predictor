/**
 * マイグレーション 241（記事の書き手の読み取り専用ロール article_ro、ADR-0120）が、RLS の表を0行に化けさせず、書けず、読ませない列・表を読ませないことを守る。
 * PGlite に、マイグレーションが GRANT する表の縮約版（RLS 有効・anon だけの policy か PUBLIC の policy）を作り、241 を当てて確かめる。本番には接続しない。
 *
 *   (a) 当てた後、article_ro は全表で行を読める（policy が anon だけの表も0行に化けない）
 *   (b) INSERT・UPDATE・DELETE できず、BYPASSRLS ではない
 *   (c) 読ませない列（outer_alert_daily.calib・race_pit_comments.comment_text・race_pit_reports.reporter_name）と表（site_feedback）は読めず、列単位の表の SELECT * は権限のエラー
 *   (d) predictions は is_shadow=false の行だけ見える
 *   (e) PUBLIC が呼べる SECURITY DEFINER 関数があれば、末尾の検査が例外で全体を戻す
 *   (f) 末尾の戻しの SQL で article_ro が消える
 *
 * 実行: node scripts/maintenance/verify-article-ro-migration.js
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../docs/db-migration/241_article_ro_readonly_role.sql",
);
const sql = fs.readFileSync(FILE, "utf8");
const rollback = sql
  .match(/-- ROLLBACK-BEGIN\n([\s\S]*?)-- ROLLBACK-END/)?.[1]
  .split("\n")
  .map((l) => l.replace(/^-- ?/, ""))
  .join("\n");

const granted = [
  ...new Set(
    [
      ...sql.matchAll(
        /^GRANT SELECT(?: \([^)]*\))? ON public\.(\w+) TO article_ro;/gm,
      ),
    ].map((m) => m[1]),
  ),
];
const withPolicy = new Set(
  [...sql.matchAll(/^CREATE POLICY article_ro_read ON public\.(\w+) /gm)].map(
    (m) => m[1],
  ),
);

const SPECIAL_COLUMNS = {
  outer_alert_daily:
    "race_date date, boats int, alerts int, rookie_day int, rookie_monthly_avg int, generated_at timestamptz, calib int",
  race_pit_comments:
    "race_id text, boat_number int, racer_id int, confidence_stars int, previous_race_number int, created_at timestamptz, comment_text text",
  race_pit_reports:
    "race_id text, status text, target_from timestamptz, target_to timestamptz, comment_count int, created_at timestamptz, updated_at timestamptz, reporter_name text, raw_storage_path text",
  predictions: "id int, is_shadow boolean NOT NULL DEFAULT false",
};

const fixture = () => {
  const out = [
    "CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;",
    "GRANT USAGE ON SCHEMA public TO anon, authenticated;",
    "CREATE TABLE public.site_feedback (id int, comment text); ALTER TABLE public.site_feedback ENABLE ROW LEVEL SECURITY;",
    "INSERT INTO public.site_feedback VALUES (1, 'x');",
    // 読ませない表（末尾の検査が参照する）
    "CREATE TABLE public.sns_oauth_tokens (id int); CREATE TABLE public.analogy_feedback (id int); CREATE TABLE public.racer_news (id int, summary text);",
  ];
  for (const t of granted) {
    out.push(
      `CREATE TABLE public.${t} (${SPECIAL_COLUMNS[t] ?? "id int, v int"});`,
      `ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY;`,
      t === "predictions"
        ? `CREATE POLICY pub ON public.${t} FOR SELECT TO PUBLIC USING (is_shadow = false);`
        : withPolicy.has(t)
          ? `CREATE POLICY anon_only ON public.${t} FOR SELECT TO anon, authenticated USING (true);`
          : `CREATE POLICY pub ON public.${t} FOR SELECT TO PUBLIC USING (true);`,
      `INSERT INTO public.${t} DEFAULT VALUES;`,
    );
  }
  out.push("INSERT INTO public.predictions (id, is_shadow) VALUES (2, true);");
  return out.join("\n");
};

let failures = 0;
function check(label, pass, detail = "") {
  if (pass) console.log(`[OK] ${label}`);
  else {
    failures++;
    console.error(`[NG] ${label}${detail ? `: ${detail}` : ""}`);
  }
}
const asRo = async (db, q) => {
  await db.exec("SET ROLE article_ro");
  try {
    return await db.query(q);
  } finally {
    await db.exec("RESET ROLE");
  }
};
const fails = async (fn) => {
  try {
    await fn();
    return false;
  } catch {
    return true;
  }
};
const fresh = async () => {
  const db = new PGlite();
  await db.exec(fixture());
  return db;
};

check("GRANT する表を読み取れた", granted.length >= 70, `${granted.length} 表`);

const db = await fresh();
await db.exec(sql);

const zero = [];
for (const t of granted) {
  const r = await asRo(db, `SELECT count(*) AS n FROM public.${t}`);
  if (Number(r.rows[0].n) < 1) zero.push(t);
}
check(
  "(a) 全表で article_ro が行を読める（0行に化けない）",
  zero.length === 0,
  zero.join(","),
);

const attrs = (
  await db.query(
    "SELECT rolbypassrls, rolsuper, rolconnlimit FROM pg_roles WHERE rolname='article_ro'",
  )
).rows[0];
check(
  "(b) BYPASSRLS でなく、接続は1本",
  !attrs.rolbypassrls && !attrs.rolsuper && attrs.rolconnlimit === 1,
);
check(
  "(b) 書き込みできない",
  (await fails(() => asRo(db, "INSERT INTO public.races DEFAULT VALUES"))) &&
    (await fails(() => asRo(db, "UPDATE public.races SET v = 1"))) &&
    (await fails(() => asRo(db, "DELETE FROM public.races"))),
);

check(
  "(c) site_feedback を読めない",
  await fails(() => asRo(db, "SELECT * FROM public.site_feedback")),
);
for (const [t, col] of [
  ["outer_alert_daily", "calib"],
  ["race_pit_comments", "comment_text"],
  ["race_pit_reports", "reporter_name"],
]) {
  check(
    `(c) ${t}.${col} を読めない`,
    await fails(() => asRo(db, `SELECT ${col} FROM public.${t}`)),
  );
  check(
    `(c) ${t} の SELECT * は権限のエラー`,
    await fails(() => asRo(db, `SELECT * FROM public.${t}`)),
  );
}
check(
  "(c) 列を名指しすれば読める",
  (await asRo(db, "SELECT race_date, boats FROM public.outer_alert_daily")).rows
    .length === 1,
);

const pred = await asRo(db, "SELECT count(*) AS n FROM public.predictions");
check("(d) predictions は is_shadow=false だけ", Number(pred.rows[0].n) === 1);

const dbBad = await fresh();
await dbBad.exec(
  "CREATE FUNCTION public.leaky() RETURNS int LANGUAGE sql SECURITY DEFINER AS 'SELECT 1';",
);
const rejected = await fails(() => dbBad.exec(sql));
await dbBad.exec("ROLLBACK");
check(
  "(e) PUBLIC が呼べる SECURITY DEFINER 関数があると例外で全体を戻す",
  rejected,
);
check(
  "(e) 戻った後に article_ro が残らない",
  (await dbBad.query("SELECT 1 FROM pg_roles WHERE rolname='article_ro'")).rows
    .length === 0,
);

check(
  "(f) 戻しの SQL がある",
  typeof rollback === "string" && rollback.includes("DROP ROLE article_ro"),
);
await db.exec(rollback);
check(
  "(f) 戻した後に article_ro が無い",
  (await db.query("SELECT 1 FROM pg_roles WHERE rolname='article_ro'")).rows
    .length === 0,
);

if (failures > 0) {
  console.error(`verify-article-ro-migration: ${failures} 件失敗`);
  process.exit(1);
}
console.log("OK: article_ro のマイグレーション（241）");
