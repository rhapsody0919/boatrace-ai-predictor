/**
 * 窓口が PR を入れてよいかの判定（windowPrRules.js の classify・凍結の窓・CODEOWNERS の型）を固定する。外部接続なし。
 * - check が1つでも fail・cancel なら赤、pending があれば待ち、全部 pass・skipping でだけ先へ進む（guard-weakening も同じ扱い）
 * - CODEOWNERS の場所は GitHub の Approve 待ち（BLOCKED）の間オーナー、CLEAN なら入れる。.claude/・AGENTS.md は会話の承認が要る。画面の PR は通ったファン評価の行が要る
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
  migrationClashes,
  ownerFiles,
  ownerNote,
  ownerSession,
} from "./windowPrRules.js";

const patterns = codeownerPatterns(
  [
    "# 注釈",
    "",
    "/.github/                 @o",
    "/owned-root.txt           @o",
    "/zz-guarded/**            @o",
    "/scripts/maintenance/guard_weakening/**  @o",
    "/scripts/maintenance/verify-pr-*.js  @o",
  ].join("\n"),
);
assert.deepEqual(patterns, [
  ".github/",
  "owned-root.txt",
  "zz-guarded/**",
  "scripts/maintenance/guard_weakening/**",
  "scripts/maintenance/verify-pr-*.js",
]);

// 型の当たり方
assert.equal(matchesPattern(".github/workflows/ci.yml", ".github/"), true);
assert.equal(matchesPattern("zz-guarded/217_x.sql", "zz-guarded/**"), true);
assert.equal(matchesPattern("zz-guardedx.md", "zz-guarded/**"), false);
assert.equal(matchesPattern("owned-root.txt", "owned-root.txt"), true);
// 途中の ** は階層をまたいで当たる、* は1階層だけ
assert.equal(matchesPattern("sns/a/b/package.json", "sns/**/package.json"), true);
assert.equal(matchesPattern("sns/a/b/package.json", "sns/*/package.json"), false);
assert.equal(matchesPattern("api/owned-root.txt", "owned-root.txt"), false);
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
      "sub/AGENTS.md",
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
  "src/AppShellX.jsx",
  "zz/x" + ".css",
])
  assert.equal(isScreenFile(f), true, f);
for (const f of [
  "src/pure/a.js",
  "src/services/exampleQueries.js",
  "scripts/daily/a.js",
  "notes-x/a.md",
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
const A = "local_0123abcd-0000-4000-8000-0123456789ab";
const B = "local_ffffffff-1111-4111-8111-ffffffffffff";
// 欄があれば、本文の先に別のセッションの ID があっても欄を取る（全角コロン・太字・大文字も）
assert.equal(ownerSession(`関連: ${B}\n持ち主: ${A}`), A);
assert.equal(
  ownerSession(`**持ち主：** ${A.toUpperCase().replace("LOCAL_", "local_")}`),
  A,
);
assert.equal(ownerNote(`持ち主: ${A}`), `持ち主: ${A}`);
assert.equal(ownerNote(`見本 ${A}`), `持ち主: ${A}（欄外の ID）`);
assert.equal(ownerNote("本文"), "持ち主の欄なし");
assert.equal(ownerNote(null), "持ち主の欄なし");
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
      { name: "e2e-shard", bucket: "pending" },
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
      { name: "e2e-shard", bucket: "cancel" },
      { name: "ml-tests", bucket: "fail" },
    ],
  }),
  { verdict: "red", detail: "e2e-shard,ml-tests" },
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
// CODEOWNERS の場所: Approve の無い間は GitHub が BLOCKED にする → オーナー
assert.deepEqual(
  v({ files: ["src/pure/a.js", "owned-root.txt"], mergeState: "BLOCKED" }),
  { verdict: "owner", detail: "GitHub の Approve 待ち: owned-root.txt" },
);
// Approve が付けば CLEAN になるので入れる（2026-12-16 オーナー決定）
assert.deepEqual(v({ files: ["src/pure/a.js", "owned-root.txt"] }), {
  verdict: "ok",
});
// .claude/・AGENTS.md は GitHub が止めないので、会話の承認が無ければオーナー
assert.deepEqual(v({ files: [".claude/skills/x.md"] }), {
  verdict: "owner",
  detail: ".claude/skills/x.md",
});
assert.deepEqual(v({ files: ["AGENTS.md", "owned-root.txt"] }), {
  verdict: "owner",
  detail: "AGENTS.md",
});
assert.deepEqual(v({ files: [".claude/skills/x.md"], ownerApproved: true }), {
  verdict: "ok",
});
// 複数のファイルは空白で区切って全部出す（変異で区切りが消えても気づく）
assert.deepEqual(
  v({ files: ["owned-root.txt", "zz-guarded/a.js"], mergeState: "BLOCKED" }),
  { verdict: "owner", detail: "GitHub の Approve 待ち: owned-root.txt zz-guarded/a.js" },
);
assert.deepEqual(v({ files: ["AGENTS.md", ".claude/x.md", "src/pure/a.js"] }), {
  verdict: "owner",
  detail: "AGENTS.md .claude/x.md",
});
// .claude/ だけの PR は BLOCKED でも Approve 待ちにしない（GitHub はそれを止めない）
assert.deepEqual(v({ files: [".claude/x.md"], mergeState: "BLOCKED" }), {
  verdict: "notclean",
  detail: "BLOCKED",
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

// マイグレーションの番号の衝突（12/14 に 235 が #4871 と #4884、#4884 と #4888 でぶつかった）
{
  const dir = "docs/db-migration/";
  const master = [`${dir}234_a.sql`, `${dir}233_b.sql`];
  const clashes = migrationClashes(
    [
      { number: 4871, files: [`${dir}235_x.sql`, "src/a.js"] },
      { number: 4884, files: [`${dir}235_y.sql`] },
      { number: 4888, files: [`${dir}236_z.sql`] },
      { number: 4890, files: [`${dir}234_a.sql`] }, // 既にある物の編集は衝突でない
      { number: 4891, files: [`${dir}233_c.sql`] }, // master に同じ番号
    ],
    master,
  );
  assert.deepEqual([...clashes.keys()], [4871, 4884, 4891]);
  assert.match(clashes.get(4871)[0], /235 は #4884 と同じ/);
  assert.match(clashes.get(4891)[0], /233 は master に既にある/);
  assert.equal(migrationClashes([{ number: 1, files: [`${dir}235_x.sql`] }], master).size, 0);
}
console.log("OK: migrationClashes");
