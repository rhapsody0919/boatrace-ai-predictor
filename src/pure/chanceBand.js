/** 二項の95%（正規近似）の係数 */
export const Z_95 = 1.96;

/**
 * 率が平均と比べて「偶然の幅」を超えているか。
 * 平均の率 p0・走数 n のとき、|率 − p0| > 1.96 × sqrt(p0 (1 − p0) / n) なら超えている。
 * 色は偶然の幅を超えた所だけに付ける（オーナーの決まり）。ST考察の金の札の下限に使う。
 * 率は百分率（0〜100）。走数が 0 以下・値が無いときは false
 *
 * @param {number|null|undefined} ratePct 選手の率（%）
 * @param {number|null|undefined} basePct 平均の率（%）
 * @param {number} n 率の元の走数
 * @returns {boolean}
 */
export function exceedsChanceBand(ratePct, basePct, n) {
  if (
    ratePct === null ||
    ratePct === undefined ||
    basePct === null ||
    basePct === undefined ||
    !(n > 0)
  ) {
    return false;
  }
  const p0 = basePct / 100;
  const half = Z_95 * Math.sqrt((p0 * (1 - p0)) / n);
  return Math.abs(ratePct / 100 - p0) > half;
}
