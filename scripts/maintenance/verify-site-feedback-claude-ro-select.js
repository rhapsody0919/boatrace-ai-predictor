/**
 * マイグレーション 237 が claude_ro に site_feedback の SELECT だけを与え、書き込み・関数の実行・匿名の読み取りは変えないことを守る。
 * PGlite に本番と同じロールと既定の権限（verifyData/site-feedback-migration.js の FIXTURE_SQL）を作り、
 * 本番と同じ 208 → 209 → 237 の順に当てて確かめる。本番 DB には接続しない。
 *
 *   (a) 237 の前（208・209）は claude_ro が読めない。237 の後は読め、行の数が合う（BYPASSRLS が無いと0行がエラーなしに返るため）
 *   (b) claude_ro は INSERT・UPDATE・DELETE できず、連投の制限の関数も EXECUTE できない
 *   (c) anon は今までどおり INSERT だけ（SELECT できない）
 *   (d) 2回当てても失敗しない（冪等）
 *   (e) 末尾の戻しの SQL で claude_ro が読めなくなり、行は残る
 *   (f) db-apply の検査（scripts/lib/dbApplySql.js）を通る: 止める文が無く、文は GRANT と COMMENT の2つだけ
 *
 * 実行: node scripts/maintenance/verify-site-feedback-claude-ro-select.js
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { classifyMigration, inspectMigration } from "../lib/dbApplySql.js";
import {
  BASE,
  FIXTURE_SQL,
  insert,
  readSiteFeedbackMigration,
} from "./verifyData/site-feedback-migration.js";

const FILE = "237_site_feedback_claude_ro_select.sql";
const DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../docs/db-migration",
);
const sql237 = fs.readFileSync(path.join(DIR, FILE), "utf8");
const sql209 = fs.readFileSync(
  path.join(DIR, "209_site_feedback_hourly.sql"),
  "utf8",
);
const rollback237 = sql237
  .match(/-- ROLLBACK-BEGIN\n([\s\S]*?)-- ROLLBACK-END/)?.[1]
  .split("\n")
  .map((l) => l.replace(/^-- ?/, ""))
  .join("\n");

let failures = 0;
function check(label, pass, detail = "") {
  if (pass) console.log(`[OK] ${label}`);
  else {
    failures++;
    console.error(`[NG] ${label}${detail ? `: ${detail}` : ""}`);
  }
}

const privs = async (db) =>
  (
    await db.query(`SELECT
      has_table_privilege('claude_ro', 'public.site_feedback', 'SELECT') AS ro_select,
      has_table_privilege('claude_ro', 'public.site_feedback', 'INSERT') AS ro_insert,
      has_table_privilege('claude_ro', 'public.site_feedback', 'UPDATE') AS ro_update,
      has_table_privilege('claude_ro', 'public.site_feedback', 'DELETE') AS ro_delete,
      has_function_privilege('claude_ro', 'public.site_feedback_guard()', 'EXECUTE') AS ro_exec,
      has_table_privilege('anon', 'public.site_feedback', 'SELECT') AS anon_select,
      has_table_privilege('anon', 'public.site_feedback', 'INSERT') AS anon_insert`)
  ).rows[0];

const db = new PGlite();
await db.exec(FIXTURE_SQL);
await db.exec(readSiteFeedbackMigration().sql);
await db.exec(sql209);
await db.exec(insert(BASE));

async function countAs(role) {
  await db.exec(`SET ROLE ${role}`);
  try {
    return Number(
      (await db.query("SELECT count(*) AS n FROM public.site_feedback")).rows[0]
        .n,
    );
  } finally {
    await db.exec("RESET ROLE");
  }
}

// (a)
check(
  "(a) 208・209 だけでは claude_ro は読めない",
  (await privs(db)).ro_select === false,
);
await db.exec(sql237);
let p = await privs(db);
check("(a) 237 の後は claude_ro が SELECT できる", p.ro_select === true);
const roCount = await countAs("claude_ro");
check(
  "(a) claude_ro で読んだ行の数が実際の1行と合う",
  roCount === 1,
  `count=${roCount}`,
);

// (b)
check(
  "(b) claude_ro は INSERT・UPDATE・DELETE できない",
  !p.ro_insert && !p.ro_update && !p.ro_delete,
  JSON.stringify(p),
);
check(
  "(b) claude_ro は連投の制限の関数を EXECUTE できない",
  p.ro_exec === false,
);

// (c)
check(
  "(c) anon は INSERT だけで SELECT できない",
  p.anon_insert === true && p.anon_select === false,
);

// (d)
let again = null;
try {
  await db.exec(sql237);
} catch (e) {
  again = e;
}
check("(d) 2回当てても失敗しない", again === null, again?.message);

// (e)
check(
  "(e) 戻しの SQL が末尾の注釈にある",
  typeof rollback237 === "string" && rollback237.includes("REVOKE"),
);
await db.exec(rollback237);
p = await privs(db);
const rows = Number(
  (await db.query("SELECT count(*) AS n FROM public.site_feedback")).rows[0].n,
);
check(
  "(e) 戻した後は claude_ro が読めず、行は残る",
  p.ro_select === false && rows === 1,
  `rows=${rows}`,
);

// (f)
const cls = classifyMigration(sql237, FILE);
check(
  "(f) db-apply の検査で止まらない",
  cls.label !== "stop",
  JSON.stringify(cls),
);
const heads = inspectMigration(sql237).statements.map((st) =>
  st.head.trim().split(/\s+/).slice(0, 4).join(" ").toUpperCase(),
);
const body = heads.filter((h) => !/^(BEGIN|COMMIT)/.test(h));
check(
  "(f) 文は site_feedback への GRANT SELECT と COMMENT ON TABLE の2つだけ",
  body.length === 2 &&
    body[0].startsWith("GRANT SELECT ON PUBLIC.SITE_FEEDBACK") &&
    body[1].startsWith("COMMENT ON TABLE PUBLIC.SITE_FEEDBACK"),
  JSON.stringify(heads),
);

if (failures > 0) {
  console.error(`verify-site-feedback-claude-ro-select: ${failures} 件 NG`);
  process.exit(1);
}
console.log("verify-site-feedback-claude-ro-select: OK");
