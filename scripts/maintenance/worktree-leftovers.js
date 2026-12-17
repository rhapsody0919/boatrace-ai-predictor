/**
 * worktree を消す前に見る2つの穴（ADR-0075 の 2026-12-18 の追記）。
 * (a) `git worktree remove` は --force なしでも git が無視するファイルを消す。
 *     作り直せる物の一覧に無い無視ファイル（非公開の json・分析データ等）があれば消さない。
 * (b) node_modules を symlink で貸している worktree を消すと、借りている側の build・e2e が落ちる。
 * 読むだけで何も消さない。
 */

import { execFileSync } from "node:child_process";
import { lstatSync, realpathSync } from "node:fs";
import path from "node:path";

/** 消えても作り直せる、git が無視する物（worktree 直下の名前）。 */
export const REBUILDABLE_IGNORED = [
  "node_modules",
  "dist",
  "test-results",
  "playwright-report",
  ".vite",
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

/** worktree の無視ファイル一覧。git が失敗したら null（分からない＝消さない側に倒す）。 */
export function listIgnored(worktreePath) {
  try {
    return parseIgnoredEntries(
      execFileSync("git", ["status", "--porcelain", "--ignored"], {
        encoding: "utf8",
        cwd: worktreePath,
        timeout: 30000,
        stdio: ["ignore", "pipe", "ignore"],
        maxBuffer: 16 * 1024 * 1024,
      }),
    );
  } catch {
    return null;
  }
}

/**
 * target の中を symlink で借りている worktree（others のうち）を返す。
 * 見るのは直下の REBUILDABLE_IGNORED の名前だけ。リンク先が無い（壊れた symlink）物は借りていない。
 */
export function findBorrowers(target, others) {
  let root;
  try {
    root = realpathSync(target);
  } catch {
    return [];
  }
  return others.filter((other) => {
    if (path.resolve(other) === path.resolve(target)) return false;
    return REBUILDABLE_IGNORED.some((name) => {
      const p = path.join(other, name);
      try {
        if (!lstatSync(p).isSymbolicLink()) return false;
        const real = realpathSync(p);
        return real === root || real.startsWith(`${root}${path.sep}`);
      } catch {
        return false;
      }
    });
  });
}
