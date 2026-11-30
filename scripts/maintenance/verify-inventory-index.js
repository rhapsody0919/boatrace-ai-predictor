#!/usr/bin/env node
/**
 * 棚卸し・台帳の索引（generate-inventory-index.js）の印の形が正しく、PR で足した棚卸しの md・節が印を付け忘れていないこと（2026-11-30、同じ棚卸しの作り直しが2回）。
 *
 * 確かめること:
 *   (a) 生成の論理を固定の入力で: 印の項目（what・key・as-of）の欠け・日付の形・置き場（文書の頭か節の頭）、
 *       節の見出しの割り当て、コードの囲みの中を印にしないこと、索引の並びと表の形
 *   (a') 今の docs/ の全ての印が正しい形であること（壊れた印は生成で落ちる）
 *   (b) 罠: PR で足した docs の md で、ファイル名が /(inventory|ledger|catalog|棚卸|台帳)/i か
 *       見出しが /^#+ .*(棚卸|台帳)/ に当たるのに印が無ければ落とす。既にある md に足した棚卸し・台帳の見出しは、
 *       その節に印が無ければ落とす。今ある分（PR で足していない行）は落とさない
 *
 * 見るのは `git diff <base>...HEAD`（既定 origin/master）。base を解けないとき、CI では失敗・手元ではスキップ。
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  INDEX_FILE,
  collect,
  extractMarkers,
  parseMarkerBody,
  renderIndex,
} from "./generate-inventory-index.js";
import { GENERATED_DOCS } from "./generated-docs.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const NAME_TRAP = /(inventory|ledger|catalog|棚卸|台帳)/i;
const HEADING_TRAP = /^#+ .*(棚卸|台帳)/;

/** 足した md が罠に当たるのに印が無いか（印が要るのに無ければ理由の文、要らないか有れば null） */
export function trapForAddedFile(file, text) {
  const { markers } = extractMarkers(file, text);
  if (markers.length > 0) return null;
  const hit = NAME_TRAP.test(path.basename(file))
    ? "ファイル名"
    : text.split("\n").some((l) => HEADING_TRAP.test(l.trim()))
      ? "見出し"
      : null;
  return hit ? `${file}: ${hit}が棚卸し・台帳に当たるのに印が無い` : null;
}

/** 既にある md に足した見出し（addedHeadings）のうち、罠に当たり節に印が無い物の理由の文 */
export function trapForAddedHeadings(file, text, addedHeadings) {
  const { markers } = extractMarkers(file, text);
  const headings = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /^#{1,6}\s/.test(l));
  return addedHeadings
    .filter((h) => HEADING_TRAP.test(h))
    .filter((h) => {
      const title = h.replace(/^#+\s+/, "").replace(/\s*#*\s*$/, "");
      const isFirst = headings[0] === h;
      return !markers.some((m) => m.section === title || (isFirst && m.section === null));
    })
    .map((h) => `${file}: 足した見出し「${h}」の節に印が無い`);
}

// --- (a) 生成の論理を固定の入力で ---
const ok = "<!-- inventory: what=窓; key=族×行ID; as-of=2026-11-29 -->";
assert.deepEqual(parseMarkerBody(" what=a; key=b; as-of=2026-11-30 ").errors, []);
assert.match(parseMarkerBody("what=a; as-of=2026-11-30").errors.join(), /「key」が欠けている/);
assert.match(parseMarkerBody("what=a; key=b").errors.join(), /「as-of」が欠けている/);
assert.match(parseMarkerBody("what=a; key=b; as-of=2026-02-30").errors.join(), /実在する日でない/);
assert.match(parseMarkerBody("what=a; key=b; as-of=2026/11/30").errors.join(), /YYYY-MM-DD/);
assert.match(parseMarkerBody("what=a; key=; as-of=2026-11-30").errors.join(), /「key」が欠けている/);
assert.match(parseMarkerBody("what=a; key=b; as-of=2026-11-30; who=x").errors.join(), /知らない項目/);

const doc = extractMarkers("d.md", `# 題\n\n${ok}\n\n本文\n\n## 節A\n${ok}\n\n## 節B\n本文\n`);
assert.deepEqual(doc.errors, []);
assert.deepEqual(
  doc.markers.map((m) => [m.section, m.what, m.key, m.asOf, m.line]),
  [
    [null, "窓", "族×行ID", "2026-11-29", 3],
    ["節A", "窓", "族×行ID", "2026-11-29", 8],
  ],
);
assert.equal(extractMarkers("d.md", `${ok}\n# 題\n`).markers[0].section, null, "見出しの前は文書の頭");
assert.match(
  extractMarkers("d.md", `# 題\n\n本文\n${ok}\n`).errors.join(),
  /文書の頭か節の頭/,
  "本文の後ろの印は誤り",
);
assert.deepEqual(extractMarkers("d.md", `# 題\n\n\`\`\`\n${ok}\n\`\`\`\n`).markers, [], "囲みの中は印でない");
assert.deepEqual(extractMarkers("d.md", `# 題\n\n- 書き方は \`${ok}\`\n`), { markers: [], errors: [] }, "文中の例は印でない");
assert.match(extractMarkers("d.md", "# 題\n<!-- inventory: what=a -->\n").errors.join(), /key/);

const md = renderIndex([
  { file: "docs/b.md", line: 9, section: "節|A", what: "w", key: "k", asOf: "2026-11-30" },
  { file: "docs/a.md", line: 3, section: null, what: "w2", key: "k2", asOf: "2026-11-29" },
]);
const rows = md.split("\n").filter((l) => l.startsWith("| ["));
assert.equal(rows.length, 2);
assert.match(rows[0], /^\| \[docs\/a\.md\]\(\.\.\/\.\.\/docs\/a\.md\) \| （文書の全体） \| w2 \| k2 \| 2026-11-29 \|$/);
assert.match(rows[1], /節\\\|A/, "表の区切りの | は逃がす");
assert.match(md, /^2件。$/m);

// (b) の判定の固定の入力
assert.match(trapForAddedFile("docs/design/x/job-inventory.md", "# 一覧\n"), /ファイル名/);
assert.match(trapForAddedFile("docs/design/x/notes.md", "# メモ\n\n## 会場の棚卸し\n"), /見出し/);
assert.equal(trapForAddedFile("docs/design/x/job-inventory.md", `# 一覧\n${ok}\n`), null);
assert.equal(trapForAddedFile("docs/design/x/plan.md", "# 計画\n"), null);
assert.equal(trapForAddedFile("docs/design/x/CATALOG.md", `# c\n\n${ok}\n`), null);
const tasks = `# タスク\n\n## フェーズ3: 用語の棚卸し\n${ok}\n\n## フェーズ4: 台帳\n本文\n`;
assert.deepEqual(trapForAddedHeadings("t.md", tasks, ["## フェーズ3: 用語の棚卸し"]), []);
assert.equal(trapForAddedHeadings("t.md", tasks, ["## フェーズ4: 台帳"]).length, 1);
assert.deepEqual(trapForAddedHeadings("t.md", tasks, ["## フェーズ5: 実装"]), [], "罠に当たらない見出しは見ない");
assert.deepEqual(trapForAddedHeadings("t.md", `# 台帳\n${ok}\n`, ["# 台帳"]), [], "最初の見出しは文書の頭の印で足りる");
assert.ok(GENERATED_DOCS.some((d) => d.output === INDEX_FILE), "索引が GENERATED_DOCS にある");

// --- (a') 今の docs/ の印 ---
const { markers, errors } = collect(ROOT);
if (errors.length > 0) {
  console.error(`NG: 印の誤り ${errors.length}件`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

// --- (b) PR の差分 ---
const base =
  process.argv.find((a) => a.startsWith("--base="))?.slice("--base=".length) ?? "origin/master";
const git = (args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
let diffNames;
try {
  git(["rev-parse", "--verify", "--quiet", `${base}^{commit}`]);
  diffNames = git(["diff", "--name-status", "--no-renames", `${base}...HEAD`, "--", "docs"]);
} catch (err) {
  const message = `base（${base}）との差分を取れませんでした: ${err.message.split("\n")[0]}`;
  if (process.env.CI) {
    console.error(`NG: ${message}`);
    process.exit(1);
  }
  console.log(`OK（印 ${markers.length}件）。罠はスキップ: ${message}（手元のため。CI では失敗扱い）`);
  process.exit(0);
}

const generated = new Set(GENERATED_DOCS.map((d) => d.output));
const problems = [];
for (const row of diffNames.split("\n").filter(Boolean)) {
  const [status, file] = row.split("\t");
  if (!file.endsWith(".md") || generated.has(file)) continue;
  const text = readFileSync(path.join(ROOT, file), "utf8");
  if (status === "A") {
    const p = trapForAddedFile(file, text);
    if (p) problems.push(p);
  } else if (status === "M") {
    const added = git(["diff", "-U0", "--no-renames", `${base}...HEAD`, "--", file])
      .split("\n")
      .filter((l) => /^\+#{1,6}\s/.test(l))
      .map((l) => l.slice(1).trim());
    problems.push(...trapForAddedHeadings(file, text, added));
  }
}
if (problems.length > 0) {
  console.error("NG: 棚卸し・台帳らしい文書・節に印が無い。索引に載らず、次の人が同じ棚卸しを作り直す");
  for (const p of problems) console.error(`  - ${p}`);
  console.error(
    "\n文書の頭か節の頭（見出しの直後）に1行足す: <!-- inventory: what=何を数えたか; key=行のキー; as-of=YYYY-MM-DD -->",
  );
  console.error("棚卸しでないなら、ファイル名か見出しを変える。");
  process.exit(1);
}
console.log(`OK: 印 ${markers.length}件は正しい形。PR（${base}...HEAD）の docs の md に付け忘れなし`);
