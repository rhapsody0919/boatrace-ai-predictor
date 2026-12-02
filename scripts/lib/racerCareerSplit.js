/**
 * kb 層の計算（RPC compute_racer_career_counts）が打ち切りで落ちた期間を、半分に割って数え直す。
 * 2026-12-02 にオーナーの手元の racer-career-backfill.js --era=kb が 2021-07 の半月で
 * 「AbortError: This operation was aborted」で止まった（scripts/lib/supabaseClient.js の fetch が15秒で切る。
 * それまでの半月は1〜6秒）。ADR-0104 の「落ちたら範囲を半分にしてやり直す処理を足す」の実装。
 * 数え方は足し算なので、期間を割っても足し合わせた値は同じ（mergeCareerResult が同じキーを足す）。
 */
import { addDays } from "./racerCareerSeries.js";

/** 打ち切りの失敗か（クライアントの15秒の中断・DB の statement_timeout） */
export function isTimeoutError(error) {
  const msg = String(error?.message ?? error ?? "");
  return /AbortError|aborted|57014|statement timeout|canceling statement/i.test(msg);
}

/** [from, to) の日数 */
const daysBetween = (from, to) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

/**
 * [from, to) を computeOne で数える。打ち切りで落ちたら半分に割って前・後の順に数え直し、1日でも落ちたら投げる。
 * 打ち切り以外の失敗はそのまま投げる（中身の誤りを割って隠さない）。
 * @param {(range: {from: string, to: string}) => Promise<object>} computeOne
 * @param {{from: string, to: string}} range
 * @param {{log?: (s: string) => void}} [opts]
 * @returns {Promise<Array<{from: string, to: string, result: object}>>} 数えた期間の順
 */
export async function computeSplittingOnTimeout(computeOne, range, { log = () => {} } = {}) {
  try {
    return [{ ...range, result: await computeOne(range) }];
  } catch (error) {
    const days = daysBetween(range.from, range.to);
    if (!isTimeoutError(error) || days <= 1) throw error;
    const mid = addDays(range.from, Math.floor(days / 2));
    log(`  ${range.from}〜${range.to}: 打ち切り（${error.message}）。${mid} で2つに割って数え直す`);
    const head = await computeSplittingOnTimeout(computeOne, { from: range.from, to: mid }, { log });
    const tail = await computeSplittingOnTimeout(computeOne, { from: mid, to: range.to }, { log });
    return [...head, ...tail];
  }
}
