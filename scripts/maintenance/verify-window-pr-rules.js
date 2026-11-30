/**
 * 窓口が PR を入れてよいかの判定（windowPrRules.js の classify・凍結の窓・CODEOWNERS の型）を固定する。外部接続なし。
 * - check が1つでも fail・cancel なら赤、pending があれば待ち、全部 pass・skipping でだけ先へ進む（guard-weakening も同じ扱い）
 * - CODEOWNERS の場所・.claude/・AGENTS.md を触る PR はオーナー。画面の PR は通ったファン評価の行が要る
 * - 定時の配備の前後（05:30〜06:10・11:30〜12:10・17:30〜18:10）は凍結
 */
import assert from "node:assert/strict";
import {
  classify,
  codeownerPatterns,
  hasFanEval,
  inFreeze,
  isScreenFile,
  matchesPattern,
  ownerFiles,
  ownerSession,
} from "./windowPrRules.js";

const patterns = codeownerPatterns(
  [
    "# 注釈",
    "",
    "/.github/                 @o",
    "/vercel.json              @o",
    "/docs/db-migration/**     @o",
    "/scripts/maintenance/guard_weakening/**  @o",
    "/scripts/maintenance/verify-pr-*.js  @o",
  ].join("\n"),
);
assert.deepEqual(patterns, [
  ".github/",
  "vercel.json",
  "docs/db-migration/**",
  "scripts/maintenance/guard_weakening/**",
  "scripts/maintenance/verify-pr-*.js",
]);

// 型の当たり方
assert.equal(matchesPattern(".github/workflows/ci.yml", ".github/"), true);
assert.equal(
  matchesPattern("docs/db-migration/217_x.sql", "docs/db-migration/**"),
  true,
);
assert.equal(
  matchesPattern("docs/db-migrations.md", "docs/db-migration/**"),
  false,
);
assert.equal(matchesPattern("vercel.json", "vercel.json"), true);
assert.equal(matchesPattern("api/vercel.json", "vercel.json"), false);
assert.equal(
  matchesPattern(
    "scripts/maintenance/verify-pr-size.js",
    "scripts/maintenance/verify-pr-*.js",
  ),
  true,
);
assert.equal(
  matchesPattern(
    "scripts/maintenance/verify-pr/size.js",
    "scripts/maintenance/verify-pr-*.js",
  ),
  false,
);
assert.equal(
  matchesPattern(
    "scripts/maintenance/verify-prXsize.js",
    "scripts/maintenance/verify-pr-*.js",
  ),
  false,
);

assert.deepEqual(
  ownerFiles(
    [
      ".claude/skills/a.md",
      "AGENTS.md",
      "docs/AGENTS.md",
      "src/x.js",
      ".github/CODEOWNERS",
    ],
    patterns,
  ),
  [".claude/skills/a.md", "AGENTS.md", ".github/CODEOWNERS"],
);

// 画面のファイル
for (const f of [
  "src/components/race/A.jsx",
  "src/pages/Top.jsx",
  "src/hooks/useX.js",
  "src/locales/ja/example.json",
  "src/AppShellX.jsx",
  "src/styles/example-x.css",
  "public/blog/x.css",
])
  assert.equal(isScreenFile(f), true, f);
for (const f of [
  "src/pure/a.js",
  "src/services/exampleQueries.js",
  "scripts/daily/a.js",
  "docs/a.md",
])
  assert.equal(isScreenFile(f), false, f);

// ファン評価の行
assert.equal(hasFanEval(["本文", "ファン評価: 2周、P0 0・P1 0"]), true);
assert.equal(hasFanEval(["ファン評価：1周P0 0・P1 0"]), true);
assert.equal(hasFanEval(["ファン評価: 対象なし"]), true);
assert.equal(hasFanEval(["ファン評価: 2周、P0 0・P1 1"]), false);
assert.equal(hasFanEval(["ファン評価: まだ", null]), false);
assert.equal(hasFanEval([]), false);

assert.equal(
  ownerSession(
    "持ち主のセッション: local_0123abcd-0000-4000-8000-0123456789ab です",
  ),
  "local_0123abcd-0000-4000-8000-0123456789ab",
);
assert.equal(ownerSession("無し"), null);
assert.equal(ownerSession(null), null);

// 凍結の窓（始めは含み、終わりは含まない）
for (const t of [530, 545, 609, 1130, 1209, 1730, 1809])
  assert.equal(inFreeze(t), true, String(t));
for (const t of [529, 610, 900, 1129, 1210, 1729, 1810, 2300])
  assert.equal(inFreeze(t), false, String(t));

// 振り分け
const green = [
  { name: "verify", bucket: "pass" },
  { name: "guard-weakening", bucket: "pass" },
  { name: "e2e-light", bucket: "skipping" },
];
const base = {
  hold: null,
  checks: green,
  mergeState: "CLEAN",
  files: ["src/pure/a.js"],
  patterns,
  texts: ["本文"],
};
const v = (over) => classify({ ...base, ...over });

assert.deepEqual(v({}), { verdict: "ok" });
assert.deepEqual(v({ hold: "12/4 の後" }), {
  verdict: "hold",
  detail: "12/4 の後",
});
assert.deepEqual(v({ checks: [] }), { verdict: "nochecks" });
assert.deepEqual(
  v({
    checks: [
      ...green,
      { name: "e2e", bucket: "pending" },
      { name: "x", bucket: "fail" },
    ],
  }),
  { verdict: "pending" },
);
assert.deepEqual(
  v({
    checks: [
      { name: "guard-weakening", bucket: "fail" },
      { name: "verify", bucket: "pass" },
    ],
  }),
  { verdict: "red", detail: "guard-weakening" },
);
assert.deepEqual(
  v({
    checks: [
      { name: "e2e", bucket: "cancel" },
      { name: "ml-tests", bucket: "fail" },
    ],
  }),
  { verdict: "red", detail: "e2e,ml-tests" },
);
assert.deepEqual(v({ mergeState: "DIRTY" }), { verdict: "conflict" });
assert.deepEqual(v({ mergeState: "BLOCKED" }), {
  verdict: "notclean",
  detail: "BLOCKED",
});
assert.deepEqual(v({ mergeState: "UNKNOWN" }), {
  verdict: "notclean",
  detail: "UNKNOWN",
});
assert.deepEqual(v({ files: ["src/pure/a.js", "vercel.json"] }), {
  verdict: "owner",
  detail: "vercel.json",
});
// 守る場所はオーナーの会話の承認でも飛ばさない
assert.deepEqual(v({ files: [".claude/settings.json"], ownerApproved: true }), {
  verdict: "owner",
  detail: ".claude/settings.json",
});
assert.deepEqual(v({ files: ["src/pages/Top.jsx"] }), { verdict: "nofan" });
assert.deepEqual(
  v({
    files: ["src/pages/Top.jsx"],
    texts: ["本文", "ファン評価: 1周、P0 0・P1 0"],
  }),
  { verdict: "ok" },
);
assert.deepEqual(v({ files: ["src/pages/Top.jsx"], ownerApproved: true }), {
  verdict: "ok",
});

console.log("verify-window-pr-rules: OK");
