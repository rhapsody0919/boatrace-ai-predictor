/**
 * 決まり手の前集計（winning_technique_stats・losing_technique_stats）の元の読み。race_facts（ADR-0113）から、
 * 古い読み（race_results の race_id・rank1・winning_technique）と同じ行の形を返す（レーン F、#3588 §7）。
 *
 * 絞り込みは古い読みと同じ: 不成立（race_status='no_race'）を外し、1着と決まり手のあるレースだけ、race_id が窓の日以降。
 * 古い読みの is_cancelled=false は facts に列が無い。全行 false（078_race_results_status_refund.sql）なので外しても同じ
 * （本番は PR の照合 SQL で確かめる）。集計（書き手の aggregate*）は変えない。
 */
import { fetchAll } from "./supabaseClient.js";
import { NOT_NO_RACE_FILTER } from "./raceOutcomeFilters.js";
import { checkFactsCoverWindow } from "./factsWindowGuard.js";

/** race_facts の行 → 古い読みの行（rank1 は finish_order[1]＝race_results.rank1 のまま、raceFactsMain.js resultColumns） */
export function techniqueResultsFromFacts(rows) {
  return (rows || []).map((r) => ({
    race_id: r.race_id,
    rank1: r.finish_order?.[0] ?? null,
    winning_technique: r.technique,
  }));
}

/**
 * 窓の race_facts が races を埋めているかを確かめてから読む。埋めていなければ throw（書き手は古い統計を残して落ちる）
 * @param {import("@supabase/supabase-js").SupabaseClient} client 管理者の鍵（RLS に当たらない）
 * @param {string} since YYYY-MM-DD
 * @returns {Promise<Array<{race_id: string, rank1: number|null, winning_technique: string}>>}
 */
export async function fetchTechniqueResultsFromFacts(client, since) {
  await checkFactsCoverWindow(client, since);
  const rows = await fetchAll(
    "race_facts",
    "race_id, finish_order, technique",
    (q) =>
      q
        .eq("has_result", true)
        .or(NOT_NO_RACE_FILTER)
        .not("technique", "is", null)
        .gte("race_id", since)
        .order("race_id"),
    { client },
  );
  return techniqueResultsFromFacts(rows);
}
