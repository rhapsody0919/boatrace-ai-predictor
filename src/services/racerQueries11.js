// 選手ページの「全選手の中の順位」の材料の取得（全選手×公式の1期分と、全選手×今期の集計）。領域: racer
import { supabase } from "./supabaseClient";
import { withCache } from "./core.js";
import { fetchAllPages } from "./fetchAllPages.js";
import { officialPeriodOf } from "../pure/basicInfoStatsPeriodMeet.js";
import { termStartOf } from "../pure/racerTermProgress.js";

/** 順位の計算（src/pure/racerRank.js）が読む列だけ。全選手分なので列を絞る */
export const RANK_PERIOD_COLUMNS =
  "racer_id, win_rate, top2_rate, first_count, second_count, starts, avg_st, grade, c1_entries, c1_p1";

/**
 * 公式の date の期の racer_period_stats を全選手分（約1,650行）読む。PostgREST は1000行で黙って切るので、
 * 主キー順の .range() の輪で読み切る。失敗は client の throwOnError で例外になり、そのまま上へ（ADR-0069。
 * 「順位なし」にしない）。期が決まらない日は例外。
 * @param {string} date `YYYY-MM-DD`（JST の今日）
 * @returns {Promise<{period: {periodYear:number, periodNo:number, calcFrom:string, calcTo:string}, rows: object[]}>}
 */
export function getAllRacersPeriodStatsForRank(date) {
  const period = officialPeriodOf(date);
  if (!period) throw new Error(`公式の期を決められない日: ${String(date)}`);
  return withCache(
    `racer-rank-period-stats-v1-${period.periodYear}-${period.periodNo}`,
    async () => {
      if (!supabase) throw new Error("Supabase client not initialized");
      const rows = await fetchAllPages((from, to) =>
        supabase
          .from("racer_period_stats")
          .select(RANK_PERIOD_COLUMNS)
          .eq("period_year", period.periodYear)
          .eq("period_no", period.periodNo)
          .order("racer_id")
          .range(from, to),
      );
      return { period, rows };
    },
  );
}

/** 今期の順位の計算（src/pure/racerTermRank.js）が読む列だけ */
export const RANK_TERM_COLUMNS =
  "racer_id, race_grade, is_final, p1, p2, p3, p4, p5, p6, f, l0, l1, k0, k1, s0, s1, s2";

/**
 * 今期（集計中の期。5/1・11/1 から）の racer_term_stats を全選手分（約2,700行）読む。主キー順の .range() の輪で
 * 1000行の上限を越えて読み切る。失敗は throwOnError の例外のまま上へ（「順位なし」にしない）
 * @param {string} date `YYYY-MM-DD`（JST の今日）
 * @returns {Promise<{termStart: string, rows: object[]}>}
 */
export function getAllRacersTermStatsForRank(date) {
  const termStart = termStartOf(date);
  return withCache(`racer-rank-term-stats-v1-${termStart}-${date}`, async () => {
    if (!supabase) throw new Error("Supabase client not initialized");
    const rows = await fetchAllPages((from, to) =>
      supabase
        .from("racer_term_stats")
        .select(RANK_TERM_COLUMNS)
        .eq("term_start", termStart)
        .order("racer_id")
        .order("era")
        .order("race_grade")
        .order("is_final")
        .range(from, to),
    );
    return { termStart, rows };
  });
}
