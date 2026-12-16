/**
 * モーター2連率の推移の図で、選んだ艇の節の点に付ける「優勝」「優出」の印の縦の位置（baseline の y）。
 * 既定は点の上。字（高さ約13px）がほかの艇の線にかかるなら下へ逃がす。下にも線がある、または図の下端（bottom）を越えるなら上のまま。
 * 純関数。otherYs はその節の初日の、ほかの艇の線の y
 */
export const MARK_ABOVE = 9;
export const MARK_BELOW = 17;
const hitsLine = (ys, base) => ys.some((v) => v > base - 12 && v < base + 3);

export function finalMarkBaseline(pointY, otherYs, bottom) {
  const above = pointY - MARK_ABOVE;
  const below = pointY + MARK_BELOW;
  return hitsLine(otherYs, above) && !hitsLine(otherYs, below) && below <= bottom ? below : above;
}
