#!/usr/bin/env node
/**
 * 棚卸し・台帳の索引（generate-inventory-index.js）の印の形が正しく、棚卸し・台帳らしい md・節が印を付け忘れていないこと（2026-11-30、同じ棚卸しの作り直しが2回）。
 *
 * 確かめること:
 *   (a) 生成の論理を固定の入力で: 印の項目（what・key・as-of）の欠け・日付の形・置き場（文書の頭か節の頭）、
 *       節の見出しの割り当て、コードの囲みの中・文中の例を印にしないこと、索引の並びと表の形
 *   (b) 罠の判定を固定の入力で: ファイル名が /(inventory|ledger|catalog|棚卸|台帳)/i なのに印が無い md、
 *       見出しが棚卸し・台帳に当たるのにその節にも文書の頭にも印が無い md を赤にし、今ある分（固定の表）は赤にしない
 *   (c) 今の docs/ の全ての md で、印が正しい形で、(b) の付け忘れが無いこと（checkRepo）
 *
 * 判定の本体は generate-inventory-index.js（新しい verify は child_process・fs を持てない）。
 * 今ある分は inventory-trap-baseline.json に固定した（減る向きだけ）。
 */
import assert from "node:assert/strict";
import {
  INDEX_FILE,
  checkRepo,
  extractMarkers,
  parseMarkerBody,
  renderIndex,
  trapProblems,
} from "./generate-inventory-index.js";
import { GENERATED_DOCS } from "./generated-docs.js";

// --- (a) 生成の論理 ---
const ok = "<!-- inventory: what=窓; key=族×行ID; as-of=2026-11-29 -->";
assert.deepEqual(parseMarkerBody(" what=a; key=b; as-of=2026-11-30 ").errors, []);
assert.match(parseMarkerBody("what=a; as-of=2026-11-30").errors.join(), /「key」が欠けている/);
assert.match(parseMarkerBody("what=a; key=b").errors.join(), /「as-of」が欠けている/);
assert.match(parseMarkerBody("key=b; as-of=2026-11-30").errors.join(), /「what」が欠けている/);
assert.match(parseMarkerBody("what=a; key=b; as-of=2026-02-30").errors.join(), /実在する日でない/);
assert.match(parseMarkerBody("what=a; key=b; as-of=2026/11/30").errors.join(), /YYYY-MM-DD/);
assert.match(parseMarkerBody("what=a; key=; as-of=2026-11-30").errors.join(), /「key」が欠けている/);
assert.match(parseMarkerBody("what=a; key=b; as-of=2026-11-30; who=x").errors.join(), /知らない項目/);
assert.match(parseMarkerBody("what=a; key=b; key=c; as-of=2026-11-30").errors.join(), /2回/);
assert.match(parseMarkerBody("what=a; key; as-of=2026-11-30").errors.join(), /= が無い/);
assert.equal(parseMarkerBody("what=a=b; key=k; as-of=2026-11-30").fields.what, "a=b");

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
assert.equal(extractMarkers("d.md", `## 節だけ\n${ok}\n`).markers[0].section, null, "最初の見出しの直後は文書の頭");
assert.match(extractMarkers("d.md", `# 題\n\n本文\n${ok}\n`).errors.join(), /文書の頭か節の頭/, "本文の後ろの印は誤り");
assert.deepEqual(extractMarkers("d.md", `# 題\n\n\`\`\`\n${ok}\n\`\`\`\n`).markers, [], "囲みの中は印でない");
assert.deepEqual(extractMarkers("d.md", `# 題\n\n- 書き方は \`${ok}\`\n`), { markers: [], errors: [] }, "文中の例は印でない");
assert.match(extractMarkers("d.md", "# 題\n<!-- inventory: what=a -->\n").errors.join(), /key/);
assert.match(extractMarkers("d.md", "# 題\n<!-- inventory: what=a; key=b; as-of=2026-11-30 --> 続き\n").errors.join(), /1行に/);

const md = renderIndex([
  { file: "x/b.md", line: 9, section: "節|A", what: "w", key: "k", asOf: "2026-11-30" },
  { file: "x/a.md", line: 3, section: null, what: "w2", key: "k2", asOf: "2026-11-29" },
  { file: "x/a.md", line: 1, section: null, what: "w3", key: "k3", asOf: "2026-11-28" },
]);
const rows = md.split("\n").filter((l) => l.startsWith("| ["));
assert.equal(rows.length, 3);
assert.match(rows[0], /^\| \[x\/a\.md\]\(\.\.\/\.\.\/x\/a\.md\) \| （文書の全体） \| w3 \| k3 \| 2026-11-28 \|$/);
assert.match(rows[1], /\| w2 \|/, "同じファイルは行の順");
assert.match(rows[2], /節\\\|A/, "表の区切りの | は逃がす");
assert.match(md, /^3件。$/m);
assert.match(md, /^# 棚卸し・台帳の索引$/m);
assert.ok(GENERATED_DOCS.some((d) => d.output === INDEX_FILE), "索引が GENERATED_DOCS にある");

// --- (b) 罠の判定 ---
assert.match(trapProblems("x/job-inventory.md", "# 一覧\n").join(), /ファイル名/);
assert.match(trapProblems("x/Data-CATALOG.md", "# 一覧\n").join(), /ファイル名/, "大文字も当てる");
assert.match(trapProblems("x/会場の台帳.md", "# 一覧\n").join(), /ファイル名/);
assert.match(trapProblems("x/notes.md", "# メモ\n\n## 会場の棚卸し\n").join(), /見出し「会場の棚卸し」/);
assert.deepEqual(trapProblems("x/job-inventory.md", `# 一覧\n${ok}\n`), []);
assert.deepEqual(trapProblems("x/plan.md", "# 計画\n\n## 実装\n"), []);
assert.deepEqual(trapProblems("x/notes.md", `# 台帳\n${ok}\n\n## 台帳の続き\n`), [], "文書の頭の印は全ての節を覆う");
assert.deepEqual(trapProblems("x/notes.md", "# メモ\n\n```\n# 棚卸し\n```\n"), [], "囲みの中は見出しでない");
const tasks = `# タスク\n\n## フェーズ3: 用語の棚卸し\n${ok}\n\n## フェーズ4: 台帳\n本文\n`;
assert.deepEqual(trapProblems("x/tasks.md", tasks).length, 1, "節の印はその節だけを覆う");
assert.match(trapProblems("x/tasks.md", tasks).join(), /フェーズ4/);
assert.deepEqual(trapProblems("x/tasks.md", tasks, ["フェーズ4: 台帳"]), [], "今ある見出しは赤にしない");
assert.deepEqual(trapProblems("x/job-inventory.md", "# 一覧\n", []), [], "今ある md は名で赤にしない");
assert.equal(
  trapProblems("x/job-inventory.md", "# 一覧\n\n## 新しい棚卸し\n", []).length,
  1,
  "今ある md でも、表に無い見出しを足せば赤",
);

// --- (c) 今の docs/ の全ての md ---
const { markers, errors, traps } = checkRepo();
const problems = [...errors, ...traps];
if (problems.length > 0) {
  console.error(`NG: 印の誤り ${errors.length}件・付け忘れ ${traps.length}件。索引に載らず、次の人が同じ棚卸しを作り直す`);
  for (const p of problems) console.error(`  - ${p}`);
  console.error(
    "\n文書の頭か節の頭（見出しの直後）に1行足す: <!-- inventory: what=何を数えたか; key=行のキー; as-of=YYYY-MM-DD -->",
  );
  console.error("棚卸しでないなら、ファイル名か見出しを変える。今ある分の固定の表には足さない（減る向きだけ）。");
  process.exit(1);
}
console.log(`OK: 印 ${markers.length}件は正しい形で、棚卸し・台帳らしい md・節の付け忘れは無い`);
