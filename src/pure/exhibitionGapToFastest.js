/**
 * 展示の行（展示タイム・一周・半周ラップ・まわり足）の各艇の「一番速い艇との差」。
 * 直前情報の表で値の下に出す（6艇の位置の図の代わり、オーナー 2026-12-16「全部推奨どおり」の案A）。
 * 小さいほど速い値。表示の桁（小数2桁）で丸めてから比べるので、同じに見える値は同じ差になり、同タイムの最速は全部「最速」。
 * 2艇以上に違う値が無い行（値が1艇だけ・全艇同値）は差に意味が無いので空の Map を返す（前の図と同じ線）。
 *
 * @param {Map<number, {value: number|null|undefined}>|undefined} values 艇番 → { value }
 * @returns {Map<number, {fastest: boolean, gap: number}>} 値のある艇だけ。gap は秒（小数2桁に丸めた差）
 */
export function exhibitionGapToFastest(values) {
  const points = [...(values ?? new Map())]
    .map(([boat, v]) => [boat, v?.value])
    .filter(([, value]) => typeof value === "number" && Number.isFinite(value))
    .map(([boat, value]) => [boat, Math.round(value * 100)]);
  if (points.length < 2) return new Map();
  const min = Math.min(...points.map(([, hundredths]) => hundredths));
  const max = Math.max(...points.map(([, hundredths]) => hundredths));
  if (min === max) return new Map();
  return new Map(
    points.map(([boat, hundredths]) => [
      boat,
      { fastest: hundredths === min, gap: (hundredths - min) / 100 },
    ]),
  );
}

/** 差の字。最速は呼び手が訳の「最速」を出すので null、ほかは「+0.08」 */
export function formatGapToFastest(entry) {
  if (!entry || entry.fastest) return null;
  return `+${entry.gap.toFixed(2)}`;
}
