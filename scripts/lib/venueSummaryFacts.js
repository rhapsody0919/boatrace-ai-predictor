/**
 * 会場の常設の要約（V-22・V-46・V-47、src/data/venueSummaryStats.js）を作る分析の元の読み。race_facts・run_facts（ADR-0113）から、
 * 古い読み（〜2025-12-02 は kb_archive_races・kb_archive_boats、2025-12-03〜は race_results）と同じ1レース1行を返す（レーン F）。
 *
 * 古い読みとの違い（値の差の出所）:
 * - 1着艇の進入: 本体の期間は run_facts.course（entry_course → actual_course_N の順、raceFactsMain.js）。古い読みは actual_course_N だけ
 * - 1〜6 の外の進入は NULL（inCourse）。古い読みは数えるコースの母数に入れていた
 * - race_results の行が無いレースは race_facts にあり、飛ばした数（no_winner）にだけ入る。数えるレースは同じ
 * - 返還艇の1着（古い読みの placedRanks）は facts に refund_boats が無いので外さない。完走が無いレースは不成立（race_status='no_race'）の側で外れる
 * - is_cancelled は facts に列が無い。全行 false（078_race_results_status_refund.sql、techniqueFacts.js と同じ）
 */
import { fetchAll } from "./supabaseClient.js";
import { MAIN_TABLES_START, KB_LAST_DATE } from "./kbArchiveBoundary.js";
import { checkFactsCoverWindow, checkRunFactsCoverWindow } from "./factsWindowGuard.js";

/**
 * race_facts と run_facts の行 → 1レース1行（date・venue・tech・wc＝1着艇の進入・ww＝1着艇の艇番）と飛ばした数
 * 1着艇は finish_order の先頭（kb は同着を艇番の順に詰める＝古い読みの「艇番の小さい1艇」、本体は race_results.rank1）
 */
export function venueSummaryRacesFromFacts(raceRows, runRows) {
  const courseOf = new Map((runRows || []).map((u) => [`${u.race_id}#${u.boat_number}`, u.course ?? null]));
  const races = [];
  const skipped = { no_race_or_cancelled: 0, no_winner: 0, no_technique: 0 };
  for (const r of raceRows || []) {
    if (r.race_status === "no_race" || (r.era === "kb" && !r.has_result)) { skipped.no_race_or_cancelled++; continue; }
    const ww = r.finish_order?.[0] ?? null;
    if (ww == null) { skipped.no_winner++; continue; }
    if (!r.technique) { skipped.no_technique++; continue; }
    races.push({ date: r.race_date, venue: Number(r.venue_code), tech: r.technique, wc: courseOf.get(`${r.race_id}#${ww}`) ?? null, ww });
  }
  return { races, skipped };
}

/** kb の期間の facts が kb_archive_* を埋めているか（古い表と facts の件数をそろえる） */
async function checkKbFactsCover(client, from) {
  const countOf = async (table, col, era) => {
    let q = client.from(table).select("race_id", { count: "exact", head: true }).gte(col, from);
    q = col === "race_date" ? q.lte(col, KB_LAST_DATE) : q.lt(col, MAIN_TABLES_START);
    const { count, error } = await (era ? q.eq("era", era) : q);
    if (error) throw new Error(`${table} の件数: ${error.message}`);
    if (!Number.isInteger(count)) throw new Error(`${table} の件数が読めない（${from}〜${KB_LAST_DATE}）`);
    return count;
  };
  const pairs = [["kb_archive_races", "race_facts", "race_date"], ["kb_archive_boats", "run_facts", "race_id"]];
  for (const [old, facts, col] of pairs) {
    const o = await countOf(old, col);
    const n = await countOf(facts, col, "kb");
    if (n === 0 || n < o) throw new Error(`${facts} が kb の期間を埋めていない（${from}〜${KB_LAST_DATE}: ${old} ${o} 件・${facts} ${n} 件）`);
  }
}

/**
 * 窓（from〜to、両端を含む）の facts が古い表を埋めているかを確かめてから読む。埋めていなければ throw
 * @param {import("@supabase/supabase-js").SupabaseClient} client
 * @param {string} from YYYY-MM-DD
 * @param {string} to YYYY-MM-DD
 */
export async function fetchVenueSummaryRacesFromFacts(client, from, to) {
  if (from <= KB_LAST_DATE) await checkKbFactsCover(client, from);
  const mainFrom = from < MAIN_TABLES_START ? MAIN_TABLES_START : from;
  await checkFactsCoverWindow(client, mainFrom, to);
  await checkRunFactsCoverWindow(client, mainFrom, to);
  const raceRows = await fetchAll("race_facts", "race_id,era,race_date,venue_code,has_result,race_status,technique,finish_order",
    (q) => q.gte("race_date", from).lte("race_date", to).order("race_id"), { client });
  const runRows = await fetchAll("run_facts", "race_id,boat_number,course",
    (q) => q.gte("race_id", from).lt("race_id", `${to}-99`).order("race_id").order("boat_number"), { client });
  return venueSummaryRacesFromFacts(raceRows, runRows);
}
