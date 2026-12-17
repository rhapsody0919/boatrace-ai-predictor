// 決まり手別の1着率ランキングの元の行の取得（docs/design/racer-technique-ranking/db-draft.md）。領域: racer
import { supabase } from "./supabaseClient";
import { withCache } from "./core.js";
import { fetchAllPages } from "./fetchAllPages.js";

/**
 * 表 racer_course_technique_stats（選手×実際の進入コース）から、直近365日の列を全部取る。コース群の足し合わせと順位は src/pure/racerTechniqueRanking.js。
 * 行は約9,000で 1000 を超えるので .range() のページで読み切る。失敗は client の throwOnError で例外になり、そのまま上へ（ADR-0069）
 */
export function getRacerTechniqueRows() {
  return withCache("racer-technique-rows-v1", () =>
    fetchAllPages((a, b) =>
      supabase
        .from("racer_course_technique_stats")
        .select("racer_id, course, runs_365, makuri_365, makurizashi_365, sashi_365, window_end")
        .order("racer_id")
        .order("course")
        .range(a, b),
    ),
    undefined,
    // 値の入っていない（全行 runs_365 = 0 の）取得は保存しない。列を足した直後〜次の日次までの空の値を見せ続けない
    (rows) => rows.some((r) => Number(r.runs_365) > 0),
  );
}
