/**
 * 機力指数（BOA-265）を、RPC get_motor_power_sums の機ごとの和から出す（データのキャッシュ 段3、
 * docs/design/motor-power-index-rpc/db-draft.md）。
 *
 * 今の computeMotorPowerIndex（src/utils/motorPowerIndex.js）は走ごとの残差（2着内なら100、外なら0 − 選手の全国2連率）の
 * 平均。RPC は走数・2着内・3着内・2連率の和を返すので、平均は (100 × 2着内 − 和) ÷ 走数 で同じ値になる（代数的に同じ。
 * 和を numeric で足すので浮動小数の丸めは今より小さい）。率の式は今と同じ順で計算する。
 */

/**
 * @param {{sample_count: number, hits2: number, hits3: number, baseline_sum: number|string}|null|undefined} row
 *   RPC の1行（baseline_sum は numeric で、PostgREST は数で返す。文字列でも読む）
 * @returns {{sample_count: number, actual_rate2: number, actual_rate3: number,
 *   avg_baseline_rate2: number, power_index: number}|null} 走が無ければ null（今の computeMotorPowerIndex と同じ）
 */
export function powerIndexFromSums(row) {
  const n = row?.sample_count ?? 0;
  if (!(n > 0)) return null;
  const baselineSum = Number(row.baseline_sum);
  return {
    sample_count: n,
    actual_rate2: (row.hits2 / n) * 100,
    actual_rate3: (row.hits3 / n) * 100,
    avg_baseline_rate2: baselineSum / n,
    power_index: (100 * row.hits2 - baselineSum) / n,
  };
}

/**
 * RPC に渡す機の並び。null を除き、重なりを除き、昇順（中継の CDN のキーを URL だけで決めるため）
 * @param {ReadonlyArray<number|null|undefined>} motorNumbers
 * @returns {number[]}
 */
export function motorNumbersForSums(motorNumbers) {
  return [...new Set(motorNumbers.filter((n) => n !== null && n !== undefined))].sort(
    (a, b) => a - b,
  );
}
