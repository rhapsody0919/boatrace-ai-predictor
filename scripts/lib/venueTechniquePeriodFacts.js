/**
 * 会場の決まり手の期間（venue_technique_period_stats、R-209）の元の読み。race_facts（ADR-0113）から、古い読み（race_results）と
 * 同じ行の形を返す（レーン F）。集計（venueTechniquePeriod.js の collectRaces・buildPeriodRecords）は変えない。
 *
 * - 2026-12-03 の集計から、365日の窓は本体の期間（2025-12-03〜）に収まる（sourceRanges の archive が null）。kb の期間は読まない。
 *   窓が kb にかかる集計日（2026-12-02 以前）を渡されたら throw する（古い集計日で回す用は無い）
 * - 絞り込みは古い読みと同じ: 不成立（race_status='no_race'）を外し、1着（finish_order の先頭＝race_results.rank1）と決まり手のあるレース
 * - is_cancelled は facts に列が無い。全行 false（078_race_results_status_refund.sql、techniqueFacts.js と同じ）
 */
import { fetchAll } from "./supabaseClient.js";
import { NOT_NO_RACE_FILTER } from "./raceOutcomeFilters.js";
import { checkFactsCoverWindow } from "./factsWindowGuard.js";
import { sourceRanges } from "./venueTechniquePeriod.js";

/** race_facts の行 → 古い読み（race_results）の行の形（fromLiveRow が読む列） */
export function liveRowsFromFacts(rows) {
  return (rows || []).map((r) => ({
    race_id: r.race_id,
    race_status: r.race_status ?? null,
    is_cancelled: false,
    rank1: r.finish_order?.[0] ?? null,
    winning_technique: r.technique,
  }));
}

/**
 * 集計日 today の窓の race_facts が races を埋めているかを確かめてから読む
 * @param {import("@supabase/supabase-js").SupabaseClient} client 管理者の鍵
 * @param {string} today 集計日（JST、YYYY-MM-DD）
 * @returns {Promise<{ live: object[], archive: [] }>} collectRaces にそのまま渡す形
 */
export async function fetchVenueTechniquePeriodRowsFromFacts(client, today) {
  const { archive, live } = sourceRanges(today);
  if (archive) throw new Error(`集計日 ${today} の窓は kb の期間（〜${archive.to}）にかかる。facts の版は 2026-12-03 以降の集計日だけ`);
  await checkFactsCoverWindow(client, live.from, live.to);
  const rows = await fetchAll(
    "race_facts",
    "race_id, race_status, finish_order, technique",
    (q) =>
      q
        .eq("has_result", true)
        .or(NOT_NO_RACE_FILTER)
        .not("technique", "is", null)
        .gte("race_id", live.from)
        .lt("race_id", `${live.to}-99`)
        .order("race_id"),
    { client },
  );
  return { live: liveRowsFromFacts(rows), archive: [] };
}
