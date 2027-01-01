// 領域: racer。「人気と実際の勝ち数」（docs/design/racer-popularity-record/）の読み。
import { supabase } from "./supabaseClient.js";
import { withCache } from "./core.js";

/**
 * 選手ごとの、before の前日までの数（選手ごとに1行）。読めないときは例外のまま上へ出す（画面が失敗として出す）
 * @param {number[]} racerIds
 * @param {string} before YYYY-MM-DD
 * @returns {Promise<object[]>}
 */
export function getRacerPopularityRows(racerIds, before) {
  return withCache(
    `racer-popularity-v1:${before}:${racerIds.join(",")}`,
    async () => {
      const { data } = await supabase.rpc("get_racer_popularity_record", { p_racer_ids: racerIds, p_before: before });
      return data ?? [];
    },
    undefined,
    // 集計の行が無い間の応答は保存しない（始まった後に古い「無し」を見せ続けない）
    (rows) => Boolean(rows[0]?.period_start),
  );
}
