/**
 * window-pr.js の land の E2E の範囲の確かめ。land はマージを子のプロセスで呼ぶので、手のマージの関所（guard-pr-merge.js）が掛からない。
 * 同じ判定をここで掛ける: origin/master の一覧（gateConfig）で差分を判定し直し（judgeE2eScope）、全部流すべき差分なら
 * 成功した e2e-shard が origin/master の e2e/shards.json の組の数そろうか（checkE2eSelection、e2e-selected-scope 設計 2.2）。
 * 一覧を読めない・判定に失敗したら止める（関所は full に倒して組の数を飛ばすが、land は止めてよい）。
 * 一覧の変更が免除から外すだけか（関所の gateConfigRemovalOnly）は見ず、全部流すべき側で扱う（止める側）。
 */
import { checkE2eSelection } from "../lib/e2eSelectionGate.js";
import { classifyE2eScope } from "./e2e-scope.js";
import { judgeE2eScope } from "./guard-pr-merge.js";

/**
 * @param {{ pr: number, files: string[], checks: { name: string, state: string }[], gateConfig: unknown, io: object }} input
 * @returns {string | null} 止めるなら理由の文、通すなら null
 */
export function landE2eBlock({ pr, files, checks, gateConfig, io }) {
  const cannot = (why) =>
    `PR #${pr} の e2e の範囲を判定できません（${why}）。もう一度試してください。`;
  if (gateConfig == null) return cannot("origin/master の一覧を読めない");
  let scope;
  try {
    scope = classifyE2eScope(files, gateConfig).scope;
  } catch (error) {
    return cannot(error.message);
  }
  const scoped = judgeE2eScope(String(pr), scope, checks);
  if (scoped) return scoped.reason;
  if (scope !== "full") return null;
  return checkE2eSelection(String(pr), files, checks, io)?.reason ?? null;
}
