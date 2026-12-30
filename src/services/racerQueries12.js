// 決まり手別の1着率ランキングの元の行の取得（docs/design/racer-technique-ranking/db-draft.md）。領域: racer
import { supabase } from "./supabaseClient.js";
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

/**
 * 展開の材料カード（docs/design/race-tenkai-materials）の縦線の期待。選手×実進入コースの
 * nige_expected（1コース）・makuri_expected（2〜6コース。まくり1種の期待）を、racerId → コース → 行で返す。
 * 最大6選手×6コース＝36行で 1000 行に届かない。失敗は client の throwOnError で例外になり、そのまま上へ。
 * 行が無い選手・コースは索引に入らない（読み手が縦線を外す）
 */
export function getRacerCourseExpected(racerIds) {
  const ids = [...new Set(racerIds.filter((id) => id != null).map(Number))].sort((a, b) => a - b);
  if (ids.length === 0) return Promise.resolve({});
  return withCache(`racer-course-expected-v1-${ids.join("-")}`, async () => {
    const { data } = await supabase
      .from("racer_course_technique_stats")
      .select("racer_id, course, nige_expected, makuri_expected")
      .in("racer_id", ids);
    const byRacer = {};
    for (const row of data ?? []) {
      (byRacer[row.racer_id] ??= {})[row.course] = row;
    }
    return byRacer;
  });
}
