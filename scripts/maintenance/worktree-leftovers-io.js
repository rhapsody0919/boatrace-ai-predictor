/**
 * worktree-leftovers.js の判定に渡す値を、git と fs から読む殻。読むだけで何も消さない。
 */

import { execFileSync } from "node:child_process";
import { lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import { parseIgnoredEntries, REBUILDABLE_IGNORED } from "./worktree-leftovers.js";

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

/** 実体のパス。無ければ null。 */
export function realPathOrNull(p) {
  try {
    return realpathSync(p);
  } catch {
    return null;
  }
}

/** worktree 直下の REBUILDABLE_IGNORED のうち、symlink であるものの行き先（実体のパス）。壊れた物は除く。 */
export function readLinkTargets(worktreePath) {
  return REBUILDABLE_IGNORED.flatMap((name) => {
    const p = path.join(worktreePath, name);
    try {
      if (!lstatSync(p).isSymbolicLink()) return [];
    } catch {
      return [];
    }
    const real = realPathOrNull(p);
    return real ? [real] : [];
  });
}
