// 選手の走を facts（get_racer_runs、古い期間 kb を含む）から読む口（R-34、ADR-0113）。領域: racer
import { supabase } from "./supabaseClient";
import { withCache } from "./core.js";
import { officialGradeOf, tablesFromRacerRuns } from "../pure/racerRunsTables.js";
import { retryOnStatementTimeout } from "../pure/retryOnStatementTimeout.js";

/**
 * 選手 racerId の fromDate（YYYY-MM-DD）以降の走を get_racer_runs で読み、今までの6表の行の形に戻す
 * （buildRacerScopedRaceRows の入力。整形は src/services/racerScopedRaceRows.js の1か所）。
 * 関数は jsonb を1つ返すので 1000行で切れない。失敗は client の throwOnError で例外になり、そのまま上へ（ADR-0069）。
 * 応答が配列でなければ「走なし」にせず例外にする（失敗を空にしない）。
 * 冷えた1回目は 3 秒の打ち切り（57014）に近いので、その失敗のときだけ1回取り直す（読んだページが残るので2回目は通る。
 * ほかの失敗・2回目の失敗はそのまま投げる）。docs/design/racer-runs-rpc-speed/db-draft.md の U
 * @param {number} racerId
 * @param {string} fromDate
 */
export function getRacerRunsTables(racerId, fromDate) {
  return withCache(`racer-runs-tables-v1-${racerId}-${fromDate}`, async () => {
    const { data } = await retryOnStatementTimeout(() => supabase.rpc("get_racer_runs", { p_racer_id: racerId, p_from: fromDate }));
    if (!Array.isArray(data)) throw new Error(`get_racer_runs の応答が配列ではありません（選手 ${racerId}）`);
    return tablesFromRacerRuns(data, officialGradeOf);
  });
}
