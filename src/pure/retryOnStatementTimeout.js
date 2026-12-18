// DB の statement timeout（PostgreSQL の 57014）のときだけ、1回取り直す（ADR-0113 の追記・docs/design/racer-runs-rpc-speed/db-draft.md の U）。
// 冷えた1回目の get_racer_runs（730日・約620走）は打ち切りの 3 秒に近く、読んだページは共有バッファに残るので、
// 取り直した2回目は残りを読むだけで通る。ほかの失敗・2回目の失敗は握りつぶさずそのまま投げる（ADR-0069）。

export const STATEMENT_TIMEOUT_CODE = "57014";

/** @param {unknown} e */
export function isStatementTimeout(e) {
  return typeof e === "object" && e !== null && /** @type {{ code?: unknown }} */ (e).code === STATEMENT_TIMEOUT_CODE;
}

/**
 * fn を1回呼び、statement timeout（57014）で落ちたときだけもう1回呼ぶ。
 * @template T
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function retryOnStatementTimeout(fn) {
  try {
    return await fn();
  } catch (e) {
    // 理由: 種類で分ける。57014 以外（権限・応答の形・通信）は取り直しても直らないので、そのまま上へ
    if (!isStatementTimeout(e)) throw e;
    return await fn();
  }
}
