// 「この日の水面傾向」の比べる相手（ふだん）: 会場×グレードの集計（venue_grade_boat_stats）の全グレードを足した
// 会場の万舟率・平均配当・1号艇の逃げ率（M2 結果、取りまとめ 12/12 の案A'）。
// 数え方はこの日の値（venueQueries2.js の tallyDayResults）と同じ: 万舟率・平均配当の分母は3連単の払戻がある
// レース（payout_count）、逃げ率は「1号艇が逃げで1着」÷ 使えるレース（boat_number=0 の race_count）

/**
 * @param {Array<{boat_number: number, race_count: number, payout_count: number, manshu_count: number,
 *   payout_trio_sum: number, technique_breakdown: Record<string, number>|null}>} rows 1会場の全グレードの行
 * @returns {{raceCount: number, payoutCount: number, avgPayout: number|null, manshuRate: number|null,
 *   nigeRate: number|null}} 率は %（0〜100）
 */
export function venueUsualRates(rows) {
  let raceCount = 0;
  let payoutCount = 0;
  let payoutSum = 0;
  let manshuCount = 0;
  let nigeCount = 0;
  for (const r of rows) {
    if (r.boat_number === 0) {
      raceCount += r.race_count ?? 0;
      payoutCount += r.payout_count ?? 0;
      payoutSum += r.payout_trio_sum ?? 0;
      manshuCount += r.manshu_count ?? 0;
    } else if (r.boat_number === 1) {
      nigeCount += r.technique_breakdown?.nige ?? 0;
    }
  }
  return {
    raceCount,
    payoutCount,
    avgPayout: payoutCount > 0 ? payoutSum / payoutCount : null,
    manshuRate: payoutCount > 0 ? (manshuCount / payoutCount) * 100 : null,
    nigeRate: raceCount > 0 ? (nigeCount / raceCount) * 100 : null,
  };
}
