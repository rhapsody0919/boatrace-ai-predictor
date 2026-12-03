/**
 * トップスタートの前集計（top_start_stats、R-24・T-25）の元の読み。run_facts・race_facts（ADR-0113）から、古い読み
 * （race_start_timings の race_id・boat_number・start_timing・is_flying・finish_mark と、race_results の race_id・rank1）と
 * 同じ行の形を返す（レーン F）。集計（aggregateTopStarts）は変えない。
 *
 * - 走は着欄のある艇だけ（finish_mark が空でない）。run_facts は出走表の全艇にあり、ST の行が無い艇（結果の前・取りこぼし）は
 *   着欄が空なので、古い読み（ST の行がある艇）にそろう。欠場（'欠'）は古い読みと同じく aggregateTopStarts が外す
 * - 結果は不成立（race_status='no_race'）を外して1着のあるレースだけ。古い読みの is_cancelled=false は facts に列が無い。
 *   全行 false（078_race_results_status_refund.sql、exhibitionTopFacts.js と同じ）
 * - 古い読みとの差（オーナーが前後を見て入れると決めた、2026-12-03 14:35）: ST の行に着欄も成績コードも無い艇は母数から外れる。
 *   本番の直近90日で 81,504 走のうち 68 走（窓口の読み取り、2026-12-03）。着欄が空で成績コードが欠場の艇・出走表に無い艇も
 *   外れる（同じ測定で0件）
 */
import { fetchAll } from "./supabaseClient.js";
import { NOT_NO_RACE_FILTER } from "./raceOutcomeFilters.js";
import { checkFactsCoverWindow, checkRunFactsCoverWindow } from "./factsWindowGuard.js";
import { rank1RowsFromFacts } from "./exhibitionTopFacts.js";

/**
 * 窓の race_facts が races を、run_facts が race_entries を埋めているかを確かめてから読む。埋めていなければ throw（書き手は古い統計を残して落ちる）
 * @param {import("@supabase/supabase-js").SupabaseClient} client 管理者の鍵（RLS に当たらない）
 * @param {string} since YYYY-MM-DD
 * @param {string} until YYYY-MM-DD（含む、書き手は今日）。歯止めの件数を今日までで数える（夜に翌日の出走表が races に入っても止まらない）
 * @returns {Promise<{ startTimings: Array<{race_id: string, boat_number: number, start_timing: number|null, is_flying: boolean|null, finish_mark: string}>,
 *   raceResults: Array<{race_id: string, rank1: number|null}> }>}
 */
export async function fetchTopStartInputsFromFacts(client, since, until) {
  await checkFactsCoverWindow(client, since, until);
  await checkRunFactsCoverWindow(client, since, until);
  const startTimings = await fetchAll(
    "run_facts",
    "race_id, boat_number, start_timing, is_flying, finish_mark",
    (q) => q.gte("race_id", since).not("finish_mark", "is", null).order("race_id").order("boat_number"),
    { client },
  );
  const facts = await fetchAll(
    "race_facts",
    "race_id, finish_order",
    (q) => q.eq("has_result", true).or(NOT_NO_RACE_FILTER).gte("race_id", since).order("race_id"),
    { client },
  );
  // 1着が空の行は残しても aggregateTopStarts が艇番と比べるだけなので数えない（古い読みの rank1 IS NOT NULL と同じ出力）
  return { startTimings, raceResults: rank1RowsFromFacts(facts) };
}
