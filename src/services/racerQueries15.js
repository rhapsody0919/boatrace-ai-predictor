// 領域: racer。1選手の走の一覧と、その race_id の races・race_results を、同じ画面の関数が1回の読みで使う
import { supabase } from "./supabaseClient.js";
import { fetchAllPages } from "./fetchAllPages.js";
import { FETCH_ALL_BY_IN_ORDER, fetchAllByIn, withCache } from "./core.js";
import { racerHistoryCutoff } from "../utils/racerVenueBoatStats.js";

/**
 * 1選手の race_entries を、race_id が sinceRaceId 以降の窓で全件取る（BOA-1051）。
 * 1選手でも730日の窓では最大で約1460走（1日2走×730日）になりうるので、1000行の上限で
 * 黙って切れないよう、主キーで並べて .range() のページを読み切る。2026-10-25 の本番の実測で
 * 最大は1人290行（DB の開始 2025-12-02 からの約11か月分）で、まだ届いていない
 */
export function fetchRacerEntriesSince(racerId, select, sinceRaceId) {
  // 数字でない番号（/racer/abc）は DB に送らない。integer の列に送ると 400（2026-12-20 に1日約90回）。該当の走は無い
  if (!/^\d+$/.test(String(racerId ?? ""))) return Promise.resolve([]);
  return fetchAllPages((from, to) => {
    let query = supabase
      .from("race_entries")
      .select(select)
      .eq("racer_id", racerId)
      .gte("race_id", sinceRaceId);
    for (const key of FETCH_ALL_BY_IN_ORDER.race_entries) {
      query = query.order(key);
    }
    return query.range(from, to);
  });
}

// まとめた読みを共有する時間。同じ画面を開いた分の呼び出しだけを束ねる（各関数の結果のキャッシュは今まで通り）
const SHARED_READ_TTL = 60 * 1000;

const daysAgoUtc = (days) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().split("T")[0];
};

/**
 * 1選手の走の一覧（race_id・boat_number、730日の窓、race_id の昇順）。会場別成績・出走履歴・決まり手・回収率・展示の推移が同じ読みを使う。
 * 90日・180日の関数はこの中を race_id で絞る
 */
export function getRacerEntryKeys(racerId) {
  return withCache(
    `racer-entry-keys-v1-${racerId}`,
    () => fetchRacerEntriesSince(racerId, "race_id, boat_number", racerHistoryCutoff()),
    SHARED_READ_TTL,
  );
}

/** 走の一覧のうち直近 days 日の分 */
export async function getRacerEntryKeysWithin(racerId, days) {
  const since = daysAgoUtc(days);
  return (await getRacerEntryKeys(racerId)).filter((e) => e.race_id >= since);
}

// 走の一覧の全部の race_id についての読みを、1回だけ行う
function shareByRace(racerId, table, read) {
  return withCache(
    `racer-shared-${table}-v1-${racerId}`,
    async () => read((await getRacerEntryKeys(racerId)).map((e) => e.race_id)),
    SHARED_READ_TTL,
  );
}

/** 走の一覧のレースの races の行（出走履歴と会場別成績が使う） */
export function getRacerRaceRows(racerId) {
  return shareByRace(racerId, "races", (raceIds) =>
    fetchAllByIn("races", "race_id, venue_code, race_grade", "race_id", raceIds),
  );
}

/**
 * 走の一覧のレースの race_results の行（出走履歴・会場別成績・決まり手・回収率が使う）。1レース1行で、
 * 列は出走履歴が要る物に合わせる
 */
export function getRacerResultRows(racerId) {
  return shareByRace(racerId, "race_results", (raceIds) =>
    fetchAllByIn(
      "race_results",
      "race_id, rank1, rank2, rank3, rank4, rank5, rank6, winning_technique, payout_win, payout_place_1, payout_place_2, race_status, actual_course_1, actual_course_2, actual_course_3, actual_course_4, actual_course_5, actual_course_6",
      "race_id",
      raceIds,
    ),
  );
}
