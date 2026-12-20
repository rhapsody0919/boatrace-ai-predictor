/**
 * /my の「今日の会場の傾向」（my.venueTrendToday）の行を組む純関数（design.md §8 の9）。
 *
 * 元は「この日の水面傾向」（VenueDaySummaryCard、race-268〜272）と会場ランキングの「本日」（tallyVenuePayouts）。
 * 同じ定義を使い回す: 対象のレースは isUsableRaceResult、万舟は3連単（payout_trio）10,000円以上（HIGH_PAYOUT_YEN）、母数は配当のあるレース。
 * pure は utils を読めないので、この2つは呼び手（services・試験）が rules で渡す
 *
 * - 1号艇の1着: rank1 === 1。当日は実進入コース（actual_course_*）が空なので艇番で集計する。
 *   並べる直近90日の値も同じ集計（venues.avg_first_win_rate。艇番基準・同じ対象のレース）で、主語と定義がそろう。
 *   差（今日−過去）は出さない。1日の会場は最大12Rで、数Rの差は偶然の幅に収まり、符号つきの差が良し悪しに読まれる（取りまとめ 12/20）
 * - total は今日の races の行数（n/12R の12）。確定は結果の行が使えるレースの数
 */

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * @param {ReadonlyArray<{race_id: string, venue_code: number}>} races 今日の races
 * @param {ReadonlyArray<{race_id: string, rank1: number|null, payout_trio: number|null, race_status?: string|null}>} results
 * @param {Record<number, {rate: number, races: number}>} baseByVenue 会場ごとの直近90日の1号艇の1着率（%）と母数（venues.avg_first_win_rate）
 * @param {{isUsable: (result: object) => boolean, highPayoutYen: number}} rules isUsableRaceResult と HIGH_PAYOUT_YEN
 * @returns {{venueCode: number, total: number, done: number, boat1Wins: number, boat1Rate: number|null,
 *   payoutCount: number, manshuCount: number, manshuRate: number|null,
 *   baseRate: number|null, baseRaces: number}[]} 会場番号の順
 */
export function buildVenueTrendRows(races, results, baseByVenue, rules) {
  const { isUsable, highPayoutYen } = rules;
  const venueOf = new Map((races ?? []).map((r) => [r.race_id, r.venue_code]));
  const byVenue = new Map();
  for (const r of races ?? []) {
    if (!byVenue.has(r.venue_code))
      byVenue.set(r.venue_code, { venueCode: r.venue_code, total: 0, done: 0, boat1Wins: 0, payoutCount: 0, manshuCount: 0 });
    byVenue.get(r.venue_code).total += 1;
  }
  for (const res of results ?? []) {
    if (!isUsable(res)) continue;
    const v = byVenue.get(venueOf.get(res.race_id));
    if (!v) continue;
    v.done += 1;
    if (res.rank1 === 1) v.boat1Wins += 1;
    if (res.payout_trio !== null && res.payout_trio !== undefined) {
      v.payoutCount += 1;
      if (res.payout_trio >= highPayoutYen) v.manshuCount += 1;
    }
  }
  return [...byVenue.values()]
    .sort((a, b) => a.venueCode - b.venueCode)
    .map((v) => {
      const base = baseByVenue?.[v.venueCode];
      const boat1Rate = v.done > 0 ? round1((v.boat1Wins / v.done) * 100) : null;
      return {
        ...v,
        boat1Rate,
        manshuRate: v.payoutCount > 0 ? round1((v.manshuCount / v.payoutCount) * 100) : null,
        baseRate: base ? round1(base.rate) : null,
        baseRaces: base?.races ?? 0,
      };
    });
}
