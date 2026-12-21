/**
 * worktree を消す前に見る2つの穴の判定（ADR-0075 の 2026-12-18 の追記）。外から渡した値だけで決める純関数。
 * (a) `git worktree remove` は --force なしでも git が無視するファイルを消す。
 *     作り直せる物の一覧に無い無視ファイル（非公開の json・分析データ等）があれば消さない。
 * (b) node_modules を symlink で貸している worktree を消すと、借りている側の build・e2e が落ちる。
 * git を呼ぶ・fs を読む側は worktree-leftovers-io.js。
 */

import path from "node:path";

/** 消えても作り直せる、git が無視する物（worktree 直下の名前）。 */
export const REBUILDABLE_IGNORED = [
  "node_modules",
  "dist",
  "test-results",
  "playwright-report",
  ".vite",
  // e2e の結果は回すたびに作り直され、録画は e2e を録り直せば作り直せる（窓口 2026-12-18、ADR-0075 追記の一覧の「等」）
  "e2e-results.json",
  "e2e/recordings",
];

/** `git status --porcelain --ignored` の出力から、無視されている物の名前（末尾の / なし）を取り出す。 */
export function parseIgnoredEntries(statusOutput) {
  if (!statusOutput) return [];
  return statusOutput
    .split("\n")
    .filter((line) => line.startsWith("!! "))
    .map((line) => line.slice(3).replace(/\/$/, ""));
}

/** 作り直せる物の一覧に無い無視ファイル。入れ子（a/b）は一覧の外として扱う。 */
export function unexpectedIgnored(entries) {
  return entries.filter((name) => !REBUILDABLE_IGNORED.includes(name));
}

/**
 * target（実体のパス）の中を symlink で借りている worktree を返す。
 * linkTargets は「worktree のパス → その直下の REBUILDABLE_IGNORED の symlink の行き先（実体のパス）の一覧」。
 * 行き先が無い（壊れた symlink）物は一覧に入れない前提。
 */
export function findBorrowers(target, linkTargets) {
  return Object.entries(linkTargets)
    .filter(
      ([other, targets]) =>
        path.resolve(other) !== path.resolve(target) &&
        targets.some((t) => t === target || t.startsWith(`${target}${path.sep}`)),
    )
    .map(([other]) => other);
}
