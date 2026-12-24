/**
 * e2eSelectionGate.js - 手のマージ（guard-pr-merge.js）で、PR の E2E が足りる範囲を流したかを確かめる（設計 docs/design/e2e-selected-scope/design.md 2.2、段 B）。
 *   - CI が範囲を絞った（selected）なら、手元で選び直した spec が CI の流した spec に全部含まれるか（⊆）
 *   - 全部流した（full、または CI の記録が無い）なら、e2e-shard の成功が全件の組の数そろっているか
 * CI の記録は e2e-smoke-test.yml が上げる artifact（E2E_SELECTION_ARTIFACT）の JSON:
 *   { scope: "full" | "selected", specs: string[], mapSha, mapRunId, decidedAt }（上げるのは段 C。それまでは記録が無く、組の数だけを見る）
 * 判定は純関数、読み取り（gh・git）は呼ぶ側が渡す。
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { selectE2eSpecs } from "./e2eSelect.js";
import { gatherSelectInputs } from "./e2eSelectInputs.js";

export const E2E_SELECTION_ARTIFACT = "e2e-selection";
const MAP_ARTIFACT = "e2e-coverage-map";
/** 組の分け方の正本（e2e-shards.js の SHARDS_PATH と同じファイル） */
export const SHARDS_FILE = "e2e/shards.json";

const deny = (reason) => ({ decision: "deny", reason });

/**
 * @param {string} pr
 * @param {{ ci: object | null, mine: { scope: string, specs: string[], reasons: string[] } | null,
 *           checks: { name: string, state: string }[], expectedShards: number | null }} input
 * @returns {{ decision: "deny", reason: string } | null}
 */
export function judgeE2eSelection(pr, { ci, mine, checks, expectedShards }) {
  if (!ci || ci.scope === "full") {
    if (expectedShards == null) return null;
    const ok = new Set(
      checks
        .filter((c) => /^e2e-shard\b/.test(c.name) && c.state === "SUCCESS")
        .map((c) => c.name),
    ).size;
    if (ok >= expectedShards) return null;
    return deny(
      `PR #${pr} は e2e を全部流すべき差分ですが、成功した e2e-shard は ${ok} 組です（e2e/shards.json の全件は ${expectedShards} 組）。` +
        "組の分け方が変わった後の古い実行なら、master を取り込んで push し、e2e を流し直してからマージしてください（同じ sha の回し直しでは組は増えません）。",
    );
  }
  if (ci.scope !== "selected" || !Array.isArray(ci.specs))
    return deny(
      `PR #${pr} の E2E の記録（${E2E_SELECTION_ARTIFACT}）の範囲を読めません（${ci.scope}）。`,
    );
  if (!mine || mine.scope !== "selected") {
    const why = (mine?.reasons ?? ["選び直せない"]).slice(0, 5).join("・");
    return deny(
      `PR #${pr} は CI が E2E を絞りましたが、手元で選び直すと全部流すべき差分です（${why}）。e2e を全部流してからマージしてください。`,
    );
  }
  const ran = new Set(ci.specs);
  const missing = mine.specs.filter((s) => !ran.has(s));
  if (missing.length === 0) return null;
  return deny(
    `PR #${pr} は CI が流さなかった spec を、手元で選び直すと流すべきです（${missing.slice(0, 10).join(", ")}${missing.length > 10 ? ` ほか${missing.length - 10}本` : ""}）。e2e を全部流してからマージしてください。`,
  );
}

/** 選び直しの材料を読む木（関所・land の作業の木は古い master・別の枝のことがあるため、取り込んだ master で選ぶ） */
export const SELECT_TREE_REF = "origin/master";
/** 取り出す場所: spec（e2e）・spec が読む src と docs・src が import する data（モデルの JSON）。src が別の場所を import し始めたら足す */
const SELECT_TREE_DIRS = ["e2e", "src", "docs", "data"];

/**
 * 読み取りの道具。guard-pr-merge.js・window-pr.js は gh・git（失敗は null を返す形）を渡す。
 * download は run の artifact の JSON。artifact が無い（期限切れを含む）ときだけ null、一覧や中身を読めないときは例外
 * （取得の失敗を「記録なし」と取り違えて組の数だけの確かめへ落とさない）。
 * inputs は選ぶ材料。root の作業の木でなく SELECT_TREE_REF の木を一時フォルダへ出して集める。試験は download・inputs を差し替える
 */
export function guardIo({ gh, git, root }) {
  return {
    gh,
    git,
    download(runId, name) {
      const listed = gh([
        "api",
        `repos/{owner}/{repo}/actions/runs/${runId}/artifacts?per_page=100`,
        "--jq",
        `[.artifacts[] | select(.name == "${name}" and (.expired | not))] | length`,
      ]);
      if (listed === null || !/^\d+$/.test(listed))
        throw new Error(`run ${runId} の artifact の一覧を gh で読めない`);
      if (listed === "0") return null;
      const dir = mkdtempSync(path.join(tmpdir(), "e2e-artifact-"));
      try {
        if (
          gh(["run", "download", String(runId), "-n", name, "-D", dir]) === null
        )
          throw new Error(`run ${runId} の ${name} を gh で落とせない`);
        return JSON.parse(readFileSync(path.join(dir, `${name}.json`), "utf8"));
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    inputs: () => treeInputs(root, SELECT_TREE_REF),
  };
}

/** ref の木の SELECT_TREE_DIRS を一時フォルダへ出し、その木から選ぶ材料を集める（git archive の1回で出す） */
function treeInputs(root, ref) {
  const dir = mkdtempSync(path.join(tmpdir(), "e2e-select-tree-"));
  try {
    const tar = path.join(dir, "tree.tar");
    execFileSync(
      "git",
      ["-C", root, "archive", "-o", tar, ref, ...SELECT_TREE_DIRS],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
    const tree = path.join(dir, "tree");
    execFileSync("mkdir", [tree]);
    execFileSync("tar", ["-xf", tar, "-C", tree]);
    return gatherSelectInputs(tree);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** PR の先頭の E2E Smoke Test の実行から CI の記録を読む。記録が無ければ null（段 C より前の実行） */
export function loadCiSelection(pr, { gh, download }) {
  const head = gh([
    "pr",
    "view",
    pr,
    "--json",
    "headRefOid",
    "-q",
    ".headRefOid",
  ]);
  if (!head) throw new Error("PR の先頭の sha を読めない");
  const runId = gh([
    "run",
    "list",
    "--workflow",
    "e2e-smoke-test.yml",
    "--commit",
    head,
    "--json",
    "databaseId",
    "-q",
    ".[0].databaseId",
    "-L",
    "1",
  ]);
  if (runId === null) throw new Error("E2E Smoke Test の実行を gh で読めない");
  if (!/^\d+$/.test(runId)) return null;
  return download(runId, E2E_SELECTION_ARTIFACT);
}

/** CI と同じ網羅の表（mapRunId の artifact）で、master の木から選び直す。選び直せなければ例外 */
export function reselect(ci, files, { git, download, inputs }) {
  const map = download(ci.mapRunId, MAP_ARTIFACT);
  if (!map) throw new Error(`網羅の表（run ${ci.mapRunId}）を取れない`);
  if (map.sha !== ci.mapSha)
    throw new Error(
      `網羅の表の sha が CI の記録と違う（${map.sha} / ${ci.mapSha}）`,
    );
  const since = git([
    "diff",
    "--name-only",
    "--no-renames",
    map.sha,
    "origin/master",
  ]);
  if (since === null) throw new Error("表の後の変更を git で読めない");
  return selectE2eSpecs({
    changed: files,
    map,
    now: Date.parse(ci.decidedAt),
    changedSinceMap: since.split("\n").filter(Boolean),
    ...inputs(),
  });
}

/** origin/master の e2e/shards.json の組の数。PR が分け方を変えるときは比べない（null） */
export function expectedShardCount(files, { git }) {
  if (files.includes(SHARDS_FILE)) return null;
  const raw = git(["show", `origin/master:${SHARDS_FILE}`]);
  if (raw === null)
    throw new Error(`origin/master の ${SHARDS_FILE} を読めない`);
  return JSON.parse(raw).shards.length;
}

/**
 * guard-pr-merge.js から呼ぶ。読み取りに失敗したら止める（判定できないものを通さない）。
 * readCi: CI の記録を読んで ⊆ を見るか。CI が selected を書くのは段 D からで、それまでは組の数だけを見る
 * （記録の読みは gh を3回呼び、フックの30秒の上限に近づくため。段 D の前に、取得の失敗と「記録なし」を分けてから true にする）
 */
export function checkE2eSelection(
  pr,
  files,
  checks,
  io,
  { readCi = false } = {},
) {
  try {
    const ci = readCi ? loadCiSelection(pr, io) : null;
    const mine = ci?.scope === "selected" ? safeReselect(ci, files, io) : null;
    return judgeE2eSelection(pr, {
      ci,
      mine,
      checks,
      expectedShards: expectedShardCount(files, io),
    });
  } catch (error) {
    return deny(
      `PR #${pr} の E2E の範囲を確かめられません: ${error.message}。もう一度試してください。`,
    );
  }
}

function safeReselect(ci, files, io) {
  try {
    return reselect(ci, files, io);
  } catch (error) {
    return { scope: "full", specs: [], reasons: [error.message] };
  }
}
