/**
 * verify-lint-duplicates-skip.js の部品。verify ではない。差分の例のパス（実在のファイルを読まない、ただの名前）を置く。
 * パスの字を verify の本文に置くと、guard-weakening の関門がそれを「見ているデータの場所」と読むため、ここへ分けた。
 */
export const DIRS = ["src", "scripts", "api"];

/** jscpd の対象の中に足すと回す（js・mjs・cjs・jsx） */
export const ADDED_IN_DIRS = ["src/pure/a.js", "scripts/lib/b.mjs", "api/c.cjs", "src/components/d.jsx"];

/** 省ける差分: [ファイル, 足したか] */
export const SKIPPABLE = [
  ["src/pure/a.js", false],
  ["e2e/new.spec.js", true],
  ["docs/x.md", true],
  ["src/locales/ja/common.json", true],
  ["srcx/y.js", true],
];

/** 不変の試験の差分と、差分の外の相手 */
export const INVARIANT_CHANGED = [
  ["src/pure/a.js", false],
  ["scripts/lib/b.js", false],
  ["e2e/n.spec.js", true],
];
export const UNTOUCHED = ["src/other.js", "api/z.js"];
