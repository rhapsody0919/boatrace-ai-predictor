// 枠別情報タブの全選手の比べる相手（マイグレーション 233 の読み手。docs/design/waku-national-window/db-draft.md §11）。
// venueQueries.js が 400 行の線に近いので分けた
import { supabase } from "./supabaseClient";
import { withCache } from "./core.js";

/**
 * 全選手のコース別の1着率・2連対率・3連対率と母数（当社データ、[raceDate − 730日, raceDate)）
 * （マイグレーション 233 の RPC get_course_rate_baseline、PR #4741）。
 * 枠別情報タブのコース別成績の「全選手」の行。選手の「全期間」の行と同じ窓（docs/design/waku-national-window/db-draft.md §8-1）。
 * 率は百分率で、entries が0のコースは null。from・to は数えた日の最初と最後（無ければ null）。
 * 取得の失敗（未適用の PGRST202 を含む）は例外で返す。0 や null の平均に化けさせない。
 *
 * @param {string} raceDate YYYY-MM-DD（レースの日。この日のレースは入らない）
 * @returns {Promise<{from: string|null, to: string|null,
 *   national: Record<string, {entries: number, winRate: number|null, top2Rate: number|null, top3Rate: number|null}>}>}
 */
export function getCourseRateBaseline(raceDate) {
  if (typeof raceDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raceDate)) {
    return Promise.reject(
      new Error(`getCourseRateBaseline: raceDate が YYYY-MM-DD ではない: ${raceDate}`),
    );
  }
  return withCache(`course-rate-baseline-v1-${raceDate}`, async () => {
    if (!supabase) throw new Error("Supabase client not initialized");
    const { data } = await supabase.rpc("get_course_rate_baseline", {
      p_race_date: raceDate,
    });
    if (data === null || typeof data !== "object" || data.national === null || typeof data.national !== "object") {
      throw new Error("get_course_rate_baseline の返り値の形が違う（national が無い）");
    }
    return data;
  });
}
