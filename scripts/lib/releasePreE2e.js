/**
 * 配備の前の全件 E2E を起こす（docs/design/e2e-selected-scope/design.md 4章、段 C2）。Vercel Cron（api/cron/release-pre-e2e.js）が
 * 各定時（JST 05:45・11:45・17:45、release-dispatch）の60分前に呼ぶ。
 *
 * master の先の sha を読み、e2e-nightly.yml（全件と網羅の表）をその sha で workflow_dispatch する（inputs.sha、run の名前に sha が出る）。
 * 結果を定時の関所に足すのは別の段（C2-3）。この段は起こすだけで、配備は止めない。
 * - shadow: 起こさず、起こすはずだった sha だけを記録する。live: 起こす
 * - 鍵は release-dispatch と同じ GITHUB_ACTIONS_DISPATCH_TOKEN（Actions: Read and write）。新しい鍵は作らない
 * - 起こせない（鍵が無い・HTTP の失敗）は失敗にして1回目から知らせる（registry の failureAlertAfter）。網が無いまま定時が来るため
 */
import { dispatchWorkflow } from "./analogyDispatch.js";
import { fetchMasterHead } from "./releaseDispatch.js";

export const PRE_E2E_WORKFLOW = "e2e-nightly.yml";
export const PRE_E2E_TIMEOUT_MS = 15 * 1000;

/** 起こしたか・起こすはずだったかの記録（純関数）。last_report と応答の本文に使う */
export function preE2eReport({ mode, sha, committedAt, dispatched }) {
  return {
    workflow: PRE_E2E_WORKFLOW,
    sha,
    headCommittedAt: committedAt ?? null,
    mode,
    dispatched,
    ...(dispatched ? {} : { wouldDispatch: true }),
  };
}

/**
 * @param {{fetchImpl?: typeof fetch, env?: Record<string, string|undefined>}} deps
 * @returns {(ctx: {mode: string}) => Promise<object>} createScrapeCronHandler の run
 */
export function createReleasePreE2eRun({
  fetchImpl = fetch,
  env = process.env,
} = {}) {
  return async (ctx) => {
    const token = env.GITHUB_ACTIONS_DISPATCH_TOKEN;
    if (!token) {
      return {
        outcome: "error",
        error:
          "GITHUB_ACTIONS_DISPATCH_TOKEN が未設定（Vercel の環境変数）。配備の前の全件を起こせない",
      };
    }
    const timed = (url, init) =>
      fetchImpl(url, {
        ...init,
        signal: AbortSignal.timeout(PRE_E2E_TIMEOUT_MS),
      });
    let head;
    try {
      head = await fetchMasterHead({ fetchImpl: timed, token });
    } catch (error) {
      return {
        outcome: "error",
        error: `master の先を読めない: ${error.message}`,
      };
    }
    if (!head?.sha) {
      return { outcome: "error", error: "master の先の sha が空だった" };
    }
    if (ctx.mode !== "live") {
      const report = preE2eReport({
        ...head,
        mode: ctx.mode,
        dispatched: false,
      });
      return { rowsWritten: 0, report, body: report };
    }
    try {
      await dispatchWorkflow({
        fetchImpl: timed,
        token,
        workflow: PRE_E2E_WORKFLOW,
        inputs: { sha: head.sha },
      });
    } catch (error) {
      return {
        outcome: "error",
        error: `配備の前の全件（${PRE_E2E_WORKFLOW}）を ${head.sha.slice(0, 8)} で起こせなかった: ${error.message}`,
      };
    }
    const report = preE2eReport({ ...head, mode: ctx.mode, dispatched: true });
    return { rowsWritten: 0, report, body: report };
  };
}
