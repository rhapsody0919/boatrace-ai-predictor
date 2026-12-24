/**
 * window-pr.js の land の E2E の範囲の確かめ。land はマージを子のプロセスで呼ぶので、手のマージの関所（guard-pr-merge.js）が掛からない。
 * 同じ判定をここで掛ける: origin/master の一覧（gateConfig）で差分を判定し直し（judgeE2eScope）、全部流すべき差分なら
 * 成功した e2e-shard が origin/master の e2e/shards.json の組の数そろうか（checkE2eSelection、e2e-selected-scope 設計 2.2）。
 * 一覧を読めない・判定に失敗したら止める（関所は full に倒して組の数を飛ばすが、land は止めてよい）。
 * 差分が一覧（content-pr-gate.json）を変えるときは、関所の masterE2eScope と同じく、PR の分岐元と先頭の一覧を比べ、
 * 免除の一覧から行を外すだけ（grandfatherRemovals、オーナー 2026-10-26）なら一覧のパスを軽い組に当たるものとして扱う。
 * 読めない・外すだけでないときは全部流すべき側（止める側）。
 */
import { checkE2eSelection } from "../lib/e2eSelectionGate.js";
import {
  classifyE2eScope,
  GATE_CONFIG_PATH,
  grandfatherRemovals,
} from "./e2e-scope.js";
import { judgeE2eScope } from "./guard-pr-merge.js";

/**
 * @param {{ pr: number, files: string[], checks: { name: string, state: string }[], gateConfig: unknown,
 *           io: { prGateConfigs: () => { base: unknown, head: unknown } | null } }} input
 *   io.prGateConfigs は PR の分岐元と先頭の一覧（読めなければ null）。差分が一覧を変えるときだけ呼ぶ
 * @returns {string | null} 止めるなら理由の文、通すなら null
 */
export function landE2eBlock({ pr, files, checks, gateConfig, io }) {
  const cannot = (why) =>
    `PR #${pr} の e2e の範囲を判定できません（${why}）。もう一度試してください。`;
  if (gateConfig == null) return cannot("origin/master の一覧を読めない");
  let scope;
  try {
    scope = scopeOf(files, gateConfig, io);
  } catch (error) {
    return cannot(error.message);
  }
  const scoped = judgeE2eScope(String(pr), scope, checks);
  if (scoped) return scoped.reason;
  if (scope !== "full") return null;
  // land はフックの30秒の上限の外なので、CI の記録（artifact）も読む（段 D で CI が絞ったときの ⊆ の確かめ）
  return (
    checkE2eSelection(String(pr), files, checks, io, { readCi: true })?.reason ??
    null
  );
}

/** 関所の masterE2eScope と同じ判定（一覧の変更が外すだけなら、一覧のパスを軽い組に当たるものとして扱う） */
function scopeOf(files, gateConfig, io) {
  const plain = classifyE2eScope(files, gateConfig).scope;
  if (plain !== "full" || !files.includes(GATE_CONFIG_PATH)) return plain;
  const ifRemoval = classifyE2eScope(files, gateConfig, {
    gateConfigRemovalOnly: true,
  }).scope;
  if (ifRemoval === "full") return "full";
  const pair = io.prGateConfigs();
  return pair && grandfatherRemovals(pair.base, pair.head) !== null
    ? ifRemoval
    : "full";
}
