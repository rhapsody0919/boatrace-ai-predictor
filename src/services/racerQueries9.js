// 選手の組の優勝（節の優勝戦の1着）の材料の取得（グランプリの特集の「出場18人のこの1年の優勝」）。領域: racer
import { supabase } from "./supabaseClient";
import { FETCH_ALL_BY_IN_ORDER, fetchAllByIn, withCache } from "./core.js";
import { fetchAllPages } from "./fetchAllPages.js";

const ordered = (query, keys) => keys.reduce((q, k) => q.order(k), query);

/**
 * racerIds の選手の from〜to（YYYY-MM-DD、両端を含む）の優勝戦の材料。組み立ては src/pure/grandPrixWins.js の grandPrixWinsOf。
 * 行の数は1年で出走表が約4,500行（18人）・優勝戦と準優勝戦が数千行なので、どれも .range() のページで読み切る（1000行で切れる）。
 * 失敗は client の throwOnError で例外になり、そのまま上へ（ADR-0069。「優勝なし」にしない）
 * @param {number[]} racerIds
 * @param {string} from
 * @param {string} to
 */
export function getRacersFinalWinRows(racerIds, from, to) {
  return withCache(`racers-final-win-rows-${racerIds.join(",")}-${from}-${to}`, async () => {
    const toId = `${to}-99-99`;
    const [entries, conditions, series] = await Promise.all([
      fetchAllPages((a, b) =>
        ordered(
          supabase.from("race_entries").select("race_id, boat_number, racer_id").in("racer_id", racerIds).gte("race_id", from).lte("race_id", toId),
          FETCH_ALL_BY_IN_ORDER.race_entries,
        ).range(a, b),
      ),
      // 準優勝戦も「優勝戦」を含むので、ここでは広く取り、判定は純関数（isFinalStage）
      fetchAllPages((a, b) =>
        ordered(
          supabase.from("race_conditions").select("race_id, race_stage, race_title").like("race_stage", "%優勝戦%").gte("race_id", from).lte("race_id", toId),
          FETCH_ALL_BY_IN_ORDER.race_conditions,
        ).range(a, b),
      ),
      // 節の名前・格の補い。順延の分だけ前から始まった節も取る（その日以前に始まった節を引くため、1か月前から）
      fetchAllPages((a, b) =>
        ordered(
          supabase.from("race_series").select("venue_code, start_date, end_date, title, grade").gte("start_date", shiftMonth(from, -1)).lte("start_date", to),
          ["venue_code", "start_date"],
        ).range(a, b),
      ),
    ]);
    const finalIds = new Set(conditions.map((c) => c.race_id));
    const raceIds = [...new Set(entries.map((e) => e.race_id))].filter((id) => finalIds.has(id));
    const [results, races] = await Promise.all([
      fetchAllByIn("race_results", "race_id, rank1, race_status", "race_id", raceIds),
      fetchAllByIn("races", "race_id, venue_code, race_grade", "race_id", raceIds),
    ]);
    return { entries, conditions, results, races, series };
  });
}

const shiftMonth = (date, months) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + months, d)).toISOString().slice(0, 10);
};

/**
 * スタートの速さランキングの元の表 racer_st_ranking（1選手1行の件数と合計）を全部取る。載せる線・順位・帯は src/pure/racerStRanking.js。
 * 行は約1,600で 1000 を超えるので .range() のページで読み切る。失敗は client の throwOnError で例外になり、そのまま上へ（ADR-0069）
 */
export function getRacerStRankingRows() {
  return withCache("racer-st-ranking-v1", () =>
    fetchAllPages((a, b) =>
      supabase
        .from("racer_st_ranking")
        .select("racer_id, racer_class, window_runs, ranked_runs, top_count, rank_sum, st_sum, st_sumsq, rel_sum, rel_sumsq, rel_runs, course1_runs, window_start, window_end, window_size, rule_version, f_count, f_count_date")
        .order("racer_id")
        .range(a, b),
    ),
    undefined,
    // 0行（まだ集計していない）は保存しない。集計が始まった後に古い「0行」を見せ続けない
    (rows) => rows.length > 0,
  );
}

/**
 * 「直近30走の2連対率」の元の表 racer_recent_form（1選手1行の件数）を全部取る。載せる線・順位は src/pure/racerRecentForm.js。
 * 行は約1,600で 1000 を超えるので .range() のページで読み切る。失敗は client の throwOnError で例外になり、そのまま上へ（ADR-0069）
 */
export function getRacerRecentFormRows() {
  return withCache("racer-recent-form-v1", () =>
    fetchAllPages((a, b) =>
      supabase
        .from("racer_recent_form")
        .select("racer_id, racer_class, recent_runs, recent_top2, recent_course1, recent_start, recent_end, prev_runs, prev_top2, first_run_date, window_size, prev_days, rule_version")
        .order("racer_id")
        .range(a, b),
    ),
    undefined,
    // 0行（まだ集計していない）は保存しない
    (rows) => rows.length > 0,
  );
}
