#!/usr/bin/env node
/**
 * worktree の棚卸し。何が片付けられて、何に触ってはいけないかを分類して見せる。
 *
 * 背景: 2026-09-25時点で worktree が37本あり、12本が未コミット変更を抱え、12本が
 * マージ済みブランチの残骸だった。このプロジェクトは「新規タスクは必ずworktreeで隔離」を
 * ルールにしているため放っておくと増え続ける。一方で、他セッションが作業中の worktree や、
 * gitに入らない取り直しの効かないデータを抱えた worktree を消すと実害が出る
 * （2026-09-25に実際に数夜分の取得データを失っている）。
 *
 * このスクリプトは**何も削除しない**。分類と、安全に消せるものの削除コマンドを出すだけ。
 * 判断と実行は人間が行う。
 *
 * 使い方: npm run check:worktrees
 *
 * 検証: scripts/maintenance/verify-git-hygiene.js / verify-worktree-in-use.js
 */

import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PRECIOUS_PATHS } from "../lib/preciousPaths.js";
import { parseWorktrees, selectManagedWorktrees } from "./check-git-hygiene.js";
import { findBorrowers, unexpectedIgnored } from "./worktree-leftovers.js";
import {
  listIgnored,
  readLinkTargets,
  realPathOrNull,
} from "./worktree-leftovers-io.js";

const GIT_TIMEOUT_MS = 10000;
const GH_TIMEOUT_MS = 30000;
const LSOF_TIMEOUT_MS = 30000;
/** マージ済みでも、この時間内に HEAD が動いた worktree は片付け対象にしない */
const RECENT_HOURS = 24;
/**
 * マージ済みの PR を取る上限。1000 だと #2350 より古いマージを見ず、2026-11-25 に55本が「作業中」に残った。
 * PR の総数（11/25 で約3500）より大きく取る
 */
export const MERGED_PR_LIMIT = 10000;
const MASTER_REF = "origin/master";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

function git(args, cwd = repoRoot) {
  try {
    return execFileSync("git", args, {
      encoding: "utf8",
      timeout: GIT_TIMEOUT_MS,
      cwd,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

/**
 * マージ済みとみなすのは、MERGED の PR が見つかり、その PR の head が
 * ローカルのブランチ先頭と一致するときだけ。
 *
 * 以前は「ブランチ先頭が origin/master の祖先（ahead=0）」をマージ済みとしていた。
 * これは作業を始めたばかりでまだコミットしていない worktree（先頭 = origin/master）も
 * 満たすため、2026-09-28 に稼働中セッションの worktree 4本を「片付けてよい」と表示した。
 * PR の head との一致で見るので squash マージも拾える。マージ後にローカルで
 * 積んだコミットがあれば先頭が一致せず、マージ済みにならない。
 *
 * 先頭が PR の head の祖先（別の作業ツリーから同じ枝へ push を足し、ここは古いまま）もマージ済みとする
 * （2026-11-25 の点検で4本）。ただし先頭が master の祖先（コミット前・同名の枝を作り直した直後）は除く。
 * isAncestor(a, b) は「a が b の祖先か」。渡さなければ一致だけを見る。
 */
export function isMergedByPr({ branch, tip, mergedPrs, isAncestor = null }) {
  if (!branch || !tip || !mergedPrs) return false;
  const prs = mergedPrs.filter((pr) => pr.headRefName === branch);
  if (prs.some((pr) => pr.headRefOid === tip)) return true;
  if (!isAncestor || prs.length === 0 || isAncestor(tip, MASTER_REF)) return false;
  return prs.some((pr) => isAncestor(tip, pr.headRefOid));
}

/** `lsof -d cwd -Fn` の出力から、各プロセスのカレントディレクトリを取り出す。 */
export function parseCwdPaths(lsofOutput) {
  if (!lsofOutput) return [];
  return lsofOutput
    .split("\n")
    .filter((line) => line.startsWith("n/"))
    .map((line) => line.slice(1));
}

/** worktree の中（サブディレクトリ含む）をカレントディレクトリにしているプロセスがあるか。 */
export function hasProcessInside(worktreePath, cwdPaths) {
  return cwdPaths.some(
    (p) => p === worktreePath || p.startsWith(`${worktreePath}/`),
  );
}

/** a が b の祖先か（git merge-base --is-ancestor）。b が手元に無い等で判定できなければ false */
function isAncestor(a, b) {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", a, b], {
      timeout: GIT_TIMEOUT_MS,
      cwd: repoRoot,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}
/** HEAD が直近 RECENT_HOURS 時間以内に動いたか。 */
export function isRecentlyActive(lastActivityMs, nowMs) {
  if (lastActivityMs == null) return false;
  return nowMs - lastActivityMs < RECENT_HOURS * 60 * 60 * 1000;
}

/**
 * worktree 1本を分類する。
 * - locked   : 他のセッションが使っている（git のロック、中にプロセスがいる、他の worktree が symlink で借りている）
 * - blocked  : 触ってはいけない（未コミット変更、取り直しの効かないデータ、作り直せる物の一覧に無い無視ファイルがある）
 * - active   : マージを確認できない。作業中
 * - recent   : マージ済みだが直近に HEAD が動いた。セッションが続いている可能性がある
 * - removable: PR がマージ済みで中身も空。消してよい
 */
export function classify({
  merged,
  dirtyCount,
  precious,
  locked,
  inUse = false,
  recent = false,
  ignoredOther = [],
  borrowedBy = [],
}) {
  // ロックは他のセッションが今そこで作業している印。マージ済みでも触らない。
  // 2026-09-25、この判定が無かったため「片付けてよい」に他セッションの
  // 作業ツリーが2本並び、git 側のロックだけが削除を止めた。
  // デスクトップアプリ（Codeタブ）のセッションはロックを掛けないため、
  // 中にプロセスがいること（inUse）も同じ扱いにする（2026-09-28）。
  // node_modules 等を symlink で貸していると、消せば借りている側の build・e2e が落ちる（ADR-0075 追記）
  if (locked || inUse || borrowedBy.length > 0) return "locked";
  // 無視ファイルの一覧を取れなかった（null）ときは中身が分からないので触らない
  if (
    precious.length > 0 ||
    dirtyCount > 0 ||
    ignoredOther === null ||
    ignoredOther.length > 0
  )
    return "blocked";
  if (!merged) return "active";
  return recent ? "recent" : "removable";
}

/**
 * 全プロセスのカレントディレクトリ。`lsof +D` は配下を全走査して重いので
 * cwd だけを見る。取得できなければ null（＝使用中かどうか分からない）。
 */
function listProcessCwds() {
  try {
    return parseCwdPaths(
      execFileSync("lsof", ["-a", "-d", "cwd", "-Fn"], {
        encoding: "utf8",
        timeout: LSOF_TIMEOUT_MS,
        stdio: ["ignore", "pipe", "ignore"],
        maxBuffer: 16 * 1024 * 1024,
      }),
    );
  } catch (err) {
    // 権限の無いプロセスがあると lsof は非0で終わるが、読めた分の出力は有効
    if (typeof err.stdout === "string" && err.stdout.length > 0) {
      return parseCwdPaths(err.stdout);
    }
    return null;
  }
}

/** マージ済み PR の {headRefName, headRefOid}。取得できなければ null。 */
function listMergedPrs() {
  try {
    return JSON.parse(
      execFileSync(
        "gh",
        [
          "pr",
          "list",
          "--state",
          "merged",
          "--limit",
          String(MERGED_PR_LIMIT),
          "--json",
          "headRefName,headRefOid",
        ],
        {
          encoding: "utf8",
          timeout: GH_TIMEOUT_MS,
          cwd: repoRoot,
          stdio: ["ignore", "pipe", "ignore"],
        },
      ),
    );
  } catch {
    return null;
  }
}

/**
 * HEAD と reflog の最終更新時刻（worktree 作成・checkout・commit・reset で動く）。
 * index は自分の `git status` が書き換えうるので見ない。
 */
function lastHeadActivityMs(worktreePath) {
  const gitDir = git(["rev-parse", "--absolute-git-dir"], worktreePath);
  if (!gitDir) return null;
  const times = ["HEAD", "logs/HEAD"]
    .map((f) => path.join(gitDir, f))
    .filter((f) => existsSync(f))
    .map((f) => statSync(f).mtimeMs);
  return times.length > 0 ? Math.max(...times) : null;
}

// worktree 1本の状態を読んで分類する（git status より先に HEAD の時刻を読む）
function inspectWorktree(e, { mergedPrs, cwds, now, linkTargets }) {
  // git status より先に読む
  const recent = isRecentlyActive(lastHeadActivityMs(e.path), now);
  const dirty = git(["status", "--short"], e.path);
  const dirtyCount = dirty ? dirty.split("\n").filter(Boolean).length : 0;
  const precious = PRECIOUS_PATHS.filter((p) =>
    existsSync(path.join(e.path, p)),
  );
  const tip = e.branch ? git(["rev-parse", e.branch]) : null;
  const merged = isMergedByPr({ branch: e.branch, tip, mergedPrs, isAncestor });
  // cwd を取れなかったときは使用中の可能性を否定できないので使用中扱い
  const inUse = cwds === null || hasProcessInside(e.path, cwds);
  // --force なしの `git worktree remove` も無視ファイルを消す。作り直せる物だけのときだけ片付けてよい
  const ignored = listIgnored(e.path);
  const ignoredOther = ignored === null ? null : unexpectedIgnored(ignored);
  const real = realPathOrNull(e.path);
  const borrowedBy = real ? findBorrowers(real, linkTargets) : [];
  return {
    ...e,
    dirtyCount,
    precious,
    merged,
    inUse,
    ignoredOther,
    borrowedBy,
    kind: classify({
      merged,
      dirtyCount,
      precious,
      locked: e.locked,
      inUse,
      recent,
      ignoredOther,
      borrowedBy,
    }),
  };
}

function printSummary(
  rows,
  { removable, locked, blocked, active, recent },
  mergedPrs,
  cwds,
) {
  console.log(`worktree ${rows.length}本（メインの作業ツリーを除く）`);
  console.log(
    `  片付けてよい: ${removable.length} / 使用中: ${locked.length} / 触らない: ${blocked.length} / 作業中: ${active.length} / 直近に操作あり: ${recent.length}`,
  );
  if (mergedPrs === null) {
    console.log("");
    console.log(
      "  gh でマージ済みPRを取得できなかったため、マージ済みを判定していません（片付け対象は0件になります）。",
    );
  }
  if (cwds === null) {
    console.log("");
    console.log(
      "  lsof でプロセスの作業ディレクトリを取得できなかったため、全件を使用中として扱っています。",
    );
  }
}

function printLocked(locked) {
  if (locked.length > 0) {
    console.log("");
    console.log("## 使用中（他のセッションが使っている。触らない）");
    for (const r of locked) {
      console.log(`  ${path.basename(r.path)}  [${r.branch ?? "detached"}]`);
      const reason =
        r.borrowedBy.length > 0
          ? `他の worktree が symlink で借りている: ${r.borrowedBy.map((p) => path.basename(p)).join(", ")}`
          : (r.locked ??
            "中で動いているプロセスがある（デスクトップアプリのセッション等）");
      console.log(`    ${reason}`);
    }
    console.log("");
    console.log(
      "  そのセッションが終わるまで待つ。ロックは git 側の安全装置なので -f で外さない。",
    );
  }
}

function printBlocked(blocked) {
  if (blocked.length > 0) {
    console.log("");
    console.log(
      "## 触らない（未コミットの変更、取り直しの効かないデータ、作り直せる物の一覧に無い無視ファイルのどれかがある）",
    );
    for (const r of blocked) {
      const why = [];
      if (r.precious.length > 0) why.push(`データ: ${r.precious.join(", ")}`);
      if (r.dirtyCount > 0) why.push(`未コミット${r.dirtyCount}件`);
      if (r.ignoredOther === null)
        why.push("git が無視するファイルを読めなかった");
      else if (r.ignoredOther.length > 0)
        why.push(
          `作り直せる物の一覧に無い無視ファイル: ${r.ignoredOther.join(", ")}`,
        );
      console.log(
        `  ${path.basename(r.path)}  [${r.branch ?? "detached"}]  ${why.join(" / ")}`,
      );
    }
    const withData = blocked.filter((r) => r.precious.length > 0);
    if (withData.length > 0) {
      console.log("");
      console.log(
        "  このうちデータを抱えているものは、worktreeごと消えると復元できません。",
      );
      console.log(
        "  リポジトリ外（例: ~/boatrace-archive-backup/）へ退避してください。",
      );
    }
  }
}

function printActiveAndRecent(active, recent) {
  if (active.length > 0) {
    console.log("");
    console.log(
      "## 作業中（マージ済みPRを確認できない。コミット前の作業開始直後も含む）",
    );
    for (const r of active) {
      console.log(`  ${path.basename(r.path)}  [${r.branch ?? "detached"}]`);
    }
  }

  if (recent.length > 0) {
    console.log("");
    console.log(
      `## 直近${RECENT_HOURS}時間以内に操作あり（PRはマージ済み。セッションが続いている可能性があるので待つ）`,
    );
    for (const r of recent) {
      console.log(`  ${path.basename(r.path)}  [${r.branch ?? "detached"}]`);
    }
  }
}

function printRemovable(removable) {
  if (removable.length > 0) {
    console.log("");
    console.log(
      "## 片付けてよい（PRマージ済み・未コミットなし・データなし・使用中のプロセスなし・無視ファイルは作り直せる物だけ・借りている worktree なし）",
    );
    for (const r of removable) {
      // --force は付けない。無視ファイルは作り直せる物だけなので、git が一緒に消す
      console.log(`  git worktree remove ${r.path}`);
    }
    console.log("");
    console.log(
      "  上のコマンドは自動実行しません。内容を確認してから実行してください。",
    );
  }
}

function main() {
  const porcelain = git(["worktree", "list", "--porcelain"]);
  if (!porcelain) {
    console.error("worktree の一覧を取得できませんでした");
    process.exit(1);
  }

  const entries = selectManagedWorktrees(parseWorktrees(porcelain), repoRoot);
  const mergedPrs = listMergedPrs();
  const cwds = listProcessCwds();
  const now = Date.now();

  const linkTargets = Object.fromEntries(
    parseWorktrees(porcelain).map((e) => [e.path, readLinkTargets(e.path)]),
  );
  const rows = entries.map((e) =>
    inspectWorktree(e, { mergedPrs, cwds, now, linkTargets }),
  );

  const groups = {
    removable: rows.filter((r) => r.kind === "removable"),
    blocked: rows.filter((r) => r.kind === "blocked"),
    active: rows.filter((r) => r.kind === "active"),
    locked: rows.filter((r) => r.kind === "locked"),
    recent: rows.filter((r) => r.kind === "recent"),
  };

  printSummary(rows, groups, mergedPrs, cwds);
  printLocked(groups.locked);
  printBlocked(groups.blocked);
  printActiveAndRecent(groups.active, groups.recent);
  printRemovable(groups.removable);
}

const invokedDirectly =
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (invokedDirectly) main();
