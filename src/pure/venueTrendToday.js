/**
 * /my の「今日の会場の傾向」（my.venueTrendToday）の行を組む純関数（design.md §8 の9）。
 *
 * 元は「この日の水面傾向」（VenueDaySummaryCard、race-268〜272）と会場ランキングの「本日」（tallyVenuePayouts）。
 * 同じ定義を使い回す: 対象のレースは isUsableRaceResult、万舟は3連単（payout_trio）10,000円以上（HIGH_PAYOUT_YEN）、母数は配当のあるレース。
 * pure は utils を読めないので、この2つは呼び手（services・試験）が rules で渡す
 *
 * - 1号艇の1着: rank1 === 1。当日は実進入コース（actual_course_*）が空なので艇番で数える（前づけで崩れるのは直近1年で約1%）。
 *   比べる直近1年は進入コース1の1着率（VENUE_SUMMARY_STATS）で、艇番とコースの差があるので画面の「?」に書く
 * - 差は「今日の率 − 直近1年の率」を小数1桁のポイントで出す。確定が MIN_DONE 未満の会場は差を出さない
 *   （会場ランキングの minRaceCount と同じ目安。根拠なし）
 * - total は今日の races の行数（n/12R の12）。確定は結果の行が使えるレースの数
 */

/** 差を出す最小の確定数（目安。根拠なし。getTodaysVenueRates の minRaceCount 3 と同じ） */
export const MIN_DONE = 3;

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * @param {ReadonlyArray<{race_id: string, venue_code: number}>} races 今日の races
 * @param {ReadonlyArray<{race_id: string, rank1: number|null, payout_trio: number|null, race_status?: string|null}>} results
 * @param {{venues: Record<string, {courseRaces: number, courses: {course: number, rate: number}[]}>}} stats VENUE_SUMMARY_STATS
 * @param {{isUsable: (result: object) => boolean, highPayoutYen: number}} rules isUsableRaceResult と HIGH_PAYOUT_YEN
 * @returns {{venueCode: number, total: number, done: number, boat1Wins: number, boat1Rate: number|null,
 *   payoutCount: number, manshuCount: number, manshuRate: number|null,
 *   baseRate: number|null, baseRaces: number, diff: number|null}[]} 会場番号の順
 */
export function buildVenueTrendRows(races, results, stats, rules) {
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
      const base = stats?.venues?.[v.venueCode];
      const baseRate = base?.courseRaces > 0 ? (base.courses.find((c) => c.course === 1)?.rate ?? null) : null;
      const boat1Rate = v.done > 0 ? round1((v.boat1Wins / v.done) * 100) : null;
      return {
        ...v,
        boat1Rate,
        manshuRate: v.payoutCount > 0 ? round1((v.manshuCount / v.payoutCount) * 100) : null,
        baseRate,
        baseRaces: base?.courseRaces ?? 0,
        diff: v.done >= MIN_DONE && boat1Rate !== null && baseRate !== null ? round1(boat1Rate - baseRate) : null,
      };
    });
}
