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

const dayOf = (date) => Date.parse(`${date}T00:00:00Z`) / 86400000;

/** 系列（日付順の {date, value}）の、date の位置での線の値。その日の点があればそれ、点と点の間なら直線で補う。系列の外は null */
export function valueOnLine(series, date) {
  const exact = series.find((q) => q.date === date);
  if (exact) return exact.value;
  const d = dayOf(date);
  const next = series.findIndex((q) => dayOf(q.date) > d);
  if (next <= 0) return null;
  const a = series[next - 1];
  const b = series[next];
  const r = (d - dayOf(a.date)) / (dayOf(b.date) - dayOf(a.date));
  return a.value + (b.value - a.value) * r;
}
