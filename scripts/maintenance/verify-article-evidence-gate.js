/**
 * 記事の分析の証拠（data/analysis/articles/<id>/query.sql・result.json）の関門が、sha256・ロール・件数・窓・記事 id の食い違いを落とすことを守る。
 * 契約: docs/operation/content-pr-contract.md「分析の証拠」。設計: docs/design/article-ro/spec.md。
 * 純粋関数 evidenceErrors と、設定の許可パスだけを見る（外部接続・時計なし）。tier ci。
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256Hex } from "../lib/contentPrGateCommon.js";
import { evidenceErrors } from "../lib/contentPrGateEvidence.js";
import { evaluateContentPr } from "../content/contentPrGateEval.js";
import { makePr } from "./verifyData/content-pr-gate-make-pr.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const config = JSON.parse(
  readFileSync(join(ROOT, "scripts/content/content-pr-gate.json"), "utf8"),
);

const ID = "sample-guide";
const DIR = `data/analysis/articles/${ID}`;
const SQL = "SELECT count(*) AS n FROM races WHERE race_date >= '2026-01-01'\n";
const goodResult = () => ({
  sql_sha256: sha256Hex(SQL),
  role: "article_ro",
  fetched_at: "2026-12-18T06:00:00+09:00",
  window: { from: "2026-01-01", to: "2026-12-17" },
  row_count: 1,
  truncated: false,
  rows: [{ n: 100 }],
});
const entries = [
  { status: "A", path: `${DIR}/query.sql` },
  { status: "A", path: `${DIR}/result.json` },
];
const run = ({
  sql = SQL,
  result = goodResult(),
  ents = entries,
  manifestId = ID,
}) =>
  evidenceErrors(
    ents,
    {
      [`${DIR}/query.sql`]: sql,
      [`${DIR}/result.json`]:
        typeof result === "string" ? result : JSON.stringify(result),
    },
    { id: manifestId },
  );

const cases = [
  ["正しい証拠は通る", {}, "ok"],
  ["証拠が無い PR は何も言わない", { ents: [] }, "ok"],
  [
    "sql を書き換えると sha256 が合わない",
    { sql: `${SQL}-- x\n` },
    /sql_sha256/,
  ],
  [
    "role が claude_ro",
    { result: { ...goodResult(), role: "claude_ro" } },
    /role/,
  ],
  [
    "件数が rows と違う",
    { result: { ...goodResult(), row_count: 2 } },
    /row_count/,
  ],
  [
    "上限で切れている",
    { result: { ...goodResult(), truncated: true } },
    /truncated/,
  ],
  [
    "窓が逆",
    {
      result: {
        ...goodResult(),
        window: { from: "2026-12-01", to: "2026-01-01" },
      },
    },
    /window/,
  ],
  [
    "取った時刻が無い",
    { result: { ...goodResult(), fetched_at: "昨日" } },
    /fetched_at/,
  ],
  ["JSON が壊れている", { result: "{" }, /JSON として読めない/],
  ["manifest の記事と違う", { manifestId: "other" }, /manifest\.id/],
  ["query.sql だけ", { ents: [entries[0]] }, /一緒に/],
  [
    "SELECT で始まらない",
    {
      sql: "DELETE FROM races",
      result: { ...goodResult(), sql_sha256: sha256Hex("DELETE FROM races") },
    },
    /SELECT/,
  ],
];

let failed = 0;
for (const [name, input, expect] of cases) {
  const errors = run(input);
  const ok =
    expect === "ok" ? errors.length === 0 : errors.some((e) => expect.test(e));
  if (!ok) {
    failed++;
    console.error(`NG: ${name}: ${JSON.stringify(errors)}`);
  }
}

// 記事の PR 全体: 正しい証拠付きは通り、sha256 が違う証拠は [evidence] で落ちる
const whole = (result) =>
  evaluateContentPr(
    makePr({
      extraFiles: {
        [`data/analysis/articles/sample-guide/query.sql`]: SQL,
        [`data/analysis/articles/sample-guide/result.json`]:
          JSON.stringify(result),
      },
    }),
  );
const okWhole = whole(goodResult());
if (okWhole.errors.length !== 0) {
  failed++;
  console.error(
    `NG: 証拠付きの記事の PR が通らない: ${JSON.stringify(okWhole.errors)}`,
  );
}
const badWhole = whole({ ...goodResult(), sql_sha256: "0".repeat(64) });
if (!badWhole.errors.some((e) => /\[evidence\].*sql_sha256/.test(e))) {
  failed++;
  console.error(
    `NG: sha256 違いの証拠が記事の PR で落ちない: ${JSON.stringify(badWhole.errors)}`,
  );
}

// 許可のパス: 証拠の2ファイルだけ。.js や別の名前は許さない
const allowed = (p) =>
  config.allowedPathPatterns.some((s) => new RegExp(s).test(p));
for (const [p, want] of [
  [`${DIR}/query.sql`, true],
  [`${DIR}/result.json`, true],
  [`${DIR}/run.js`, false],
  [`${DIR}/notes.md`, false],
  [`data/analysis/articles/${ID}/sub/query.sql`, false],
]) {
  if (allowed(p) !== want) {
    failed++;
    console.error(`NG: 許可のパス ${p} は ${want} のはず`);
  }
}

if (failed > 0) {
  console.error(`verify-article-evidence-gate: ${failed} 件失敗`);
  process.exit(1);
}
console.log(`OK: 証拠の関門 ${cases.length} 例と許可のパス`);
