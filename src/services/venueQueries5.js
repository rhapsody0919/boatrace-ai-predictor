// /my の「今日の会場の傾向」の取り（venueQueries2.js が400行の線に近いので分けた）
import { supabase } from "./supabaseClient";
import { fetchAllByIn, withCache } from "./core.js";
import { getTodayJST } from "../utils/dateUtils";
import { isUsableRaceResult } from "../utils/raceResultUsable.js";
import { HIGH_PAYOUT_YEN } from "../utils/venuePayoutStats.js";
import { buildVenueTrendRows } from "../pure/venueTrendToday.js";
import { getVenueFirstWinRateRanking } from "./venueQueries2.js";

// 本日限定の集計なので、既定の30分でなく短めのTTL（getTodaysVenueRanking と同じ5分）
const TREND_TTL = 5 * 60 * 1000;

/**
 * 今日の開催場ごとの傾向の行（確定 n/総R・1号艇の1着・万舟と、並べる直近90日の1号艇の1着率）。
 * 取りは getTodaysVenueRanking と同じ（races と race_results の2本）で、集計の定義は buildVenueTrendRows。
 * 失敗は例外で返す（「今日は開催なし」に化けさせない）。開催が無い日は空の配列
 * @returns {Promise<ReturnType<typeof buildVenueTrendRows>>}
 */
export function getTodaysVenueTrend() {
  const today = getTodayJST();
  return withCache(
    `my-venue-trend-today-v2-${today}`,
    async () => {
      if (!supabase) throw new Error("Supabase client not initialized");
      const { data: races } = await supabase.from("races").select("race_id, venue_code").eq("race_date", today);
      if (!races || races.length === 0) return [];
      const [baseRows, results] = await Promise.all([
        getVenueFirstWinRateRanking(1),
        fetchAllByIn(
          "race_results",
          "race_id, rank1, payout_trio, race_status",
          "race_id",
          races.map((r) => r.race_id),
        ),
      ]);
      const baseByVenue = Object.fromEntries(baseRows.map((r) => [r.venue_code, { rate: r.first_win_rate, races: r.race_count }]));
      return buildVenueTrendRows(races, results, baseByVenue, { isUsable: isUsableRaceResult, highPayoutYen: HIGH_PAYOUT_YEN });
    },
    TREND_TTL,
  );
}
