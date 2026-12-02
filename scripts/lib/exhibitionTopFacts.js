/**
 * 展示1位の前集計（exhibition_time_top_stats）の元の読み。run_facts・race_facts（ADR-0113）から、古い読み
 * （exhibition_data の race_id・boat_number・exhibition_time と、race_results の race_id・rank1）と同じ行の形を返す
 * （レーン F の3族目、#3588 §7）。
 *
 * 絞り込みは古い読みと同じ: 展示は展示タイムのある艇だけ（不成立のレースも数える。古い読みも結果で絞っていない）、
 * 結果は不成立（race_status='no_race'）を外して1着のあるレースだけ、どちらも race_id が窓の日以降。
 * 古い読みの is_cancelled=false は facts に列が無い。全行 false（078_race_results_status_refund.sql）なので外しても同じ
 * （本番は PR の照合 SQL で確かめる）。集計（aggregateExhibitionTimeTop）は変えない。
 * 古い読みとの差: run_facts は races×race_entries の艇にしか無い。exhibition_data にあって races か race_entries に無い艇は
 * 読まない（その艇が最速だったレースでは最速が繰り上がる）。本番の件数は PR の照合 SQL の 3_x_rows で確かめる
 */
import { fetchAll } from "./supabaseClient.js";
import { NOT_NO_RACE_FILTER } from "./raceOutcomeFilters.js";
import { checkFactsCoverWindow, checkRunFactsCoverWindow } from "./factsWindowGuard.js";

/** race_facts の行 → 古い結果の行（rank1 は finish_order[1]＝race_results.rank1 のまま、raceFactsMain.js resultColumns） */
export function rank1RowsFromFacts(rows) {
  return (rows || []).map((r) => ({ race_id: r.race_id, rank1: r.finish_order?.[0] ?? null }));
}

/**
 * 窓の race_facts が races を、run_facts が race_entries を埋めているかを確かめてから読む。埋めていなければ throw（書き手は古い統計を残して落ちる）
 * @param {import("@supabase/supabase-js").SupabaseClient} client 管理者の鍵（RLS に当たらない）
 * @param {string} since YYYY-MM-DD
 * @param {string} [until] YYYY-MM-DD（含む、書き手は今日）。歯止めの件数を今日までで数える（夜に翌日の出走表が races に入っても止まらない）
 * @returns {Promise<{ exhibitionRows: Array<{race_id: string, boat_number: number, exhibition_time: number}>,
 *   raceResults: Array<{race_id: string, rank1: number|null}> }>}
 */
export async function fetchExhibitionTopInputsFromFacts(client, since, until) {
  await checkFactsCoverWindow(client, since, until);
  await checkRunFactsCoverWindow(client, since, until);
  const exhibitionRows = await fetchAll(
    "run_facts",
    "race_id, boat_number, exhibition_time",
    (q) => q.gte("race_id", since).not("exhibition_time", "is", null).order("race_id").order("boat_number"),
    { client },
  );
  const facts = await fetchAll(
    "race_facts",
    "race_id, finish_order",
    (q) => q.eq("has_result", true).or(NOT_NO_RACE_FILTER).gte("race_id", since).order("race_id"),
    { client },
  );
  return { exhibitionRows, raceResults: rank1RowsFromFacts(facts) };
}
