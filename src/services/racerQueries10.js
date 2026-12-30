// 6艇ぶんの「展示と本番の合い方」の材料の取得（直前情報の表・選手別推移の札。docs/design/racer-exhibition-reliability/）。領域: racer
import { supabase } from "./supabaseClient.js";
import { fetchAllByIn, withCache } from "./core.js";
import { runRowsOf } from "../pure/racerRunRows.js";
import { exhibitionRanksOfRace } from "../pure/exhibitionReliability.js";

const key = (raceId, boat) => `${raceId}-${boat}`;

// 同じレースの全艇の展示タイムから、艇ごとの順位を作る（race_id → 艇番 → 順位）
function exhibitionRanksByRace(exhibitions) {
  const timesByRace = new Map();
  for (const e of exhibitions) {
    if (!timesByRace.has(e.race_id)) timesByRace.set(e.race_id, new Map());
    const t = e.exhibition_time == null ? null : Number(e.exhibition_time);
    timesByRace.get(e.race_id).set(e.boat_number, t);
  }
  return new Map([...timesByRace].map(([raceId, times]) => [raceId, exhibitionRanksOfRace(times)]));
}

// 展示の F・L（start_flag）は展示STを null に、本番の F・L は本番STを null にして、平均に混ぜない
function stOf(r, ex, lateBy) {
  const flagged = r.isFlying || lateBy.has(key(r.raceId, r.boatNumber));
  return {
    exhibitionSt: ex?.start_flag || ex?.start_timing == null ? null : Number(ex.start_timing),
    startTiming: flagged ? null : r.startTiming,
  };
}

function runsByRacer(ids, entries, { exhibitions, results, starts }) {
  const exBy = new Map(exhibitions.map((e) => [key(e.race_id, e.boat_number), e]));
  const ranksBy = exhibitionRanksByRace(exhibitions);
  const lateBy = new Set(starts.filter((s) => s.is_late_start === true).map((s) => key(s.race_id, s.boat_number)));
  const racerBy = new Map(entries.map((e) => [key(e.race_id, e.boat_number), e.racer_id]));
  const out = new Map(ids.map((id) => [id, []]));
  for (const r of runRowsOf(entries, { results, starts })) {
    const k = key(r.raceId, r.boatNumber);
    out.get(racerBy.get(k)).push({
      raceId: r.raceId,
      boatNumber: r.boatNumber,
      exhibitionRank: ranksBy.get(r.raceId)?.get(r.boatNumber) ?? null,
      finishRank: r.finishRank,
      finishMark: r.finishMark,
      ...stOf(r, exBy.get(k), lateBy),
    });
  }
  return out;
}

/**
 * 指定した選手たち（6艇）の直近90日の走を、選手ごとに1組で取る（6回別々に呼ばない）。
 * 出走の行は racer_id の in() で1回、展示・結果・本番STは出た全レースを race_id の in() で1組（同じレースの6艇ぶんの展示を含む）。
 * 走ごとに: 展示のレース内順位（exhibitionRank）・着順・F/L/欠の印・展示ST と本番ST（F・L の走は null）。
 * 展示タイムの無い走は順位が null。取得の失敗は throw する（データなしにしない）。
 * @param {number[]} racerIds
 * @returns {Promise<Map<number, Array<{raceId: string, boatNumber: number, exhibitionRank: number|null, finishRank: number|null,
 *   finishMark: string|null, exhibitionSt: number|null, startTiming: number|null}>>>} 選手 → 古い順の走
 */
export function getExhibitionReliabilityRuns(racerIds) {
  const ids = [...new Set(racerIds)].sort((a, b) => a - b);
  // キャッシュは localStorage に JSON で保存され Map は {} に化けるので、保存するのは選手 id → 走の素の object（戻りで Map に戻す）
  return withCache(`exhibition-reliability-${ids.join("-")}`, async () => {
    if (ids.length === 0) return {};
    const since = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
    // 6人×90日で約360行（1000行の上限に届かない）。失敗は client の throwOnError で例外になり、そのまま上へ（ADR-0069）
    const { data: entries } = await supabase
      .from("race_entries")
      .select("race_id, boat_number, racer_id")
      .in("racer_id", ids)
      .gte("race_id", since)
      .order("race_id");
    const raceIds = [...new Set((entries ?? []).map((e) => e.race_id))];
    if (raceIds.length === 0) return Object.fromEntries(ids.map((id) => [id, []]));
    const [exhibitions, results, starts] = await Promise.all([
      fetchAllByIn("exhibition_data", "race_id, boat_number, exhibition_time, start_timing, start_flag", "race_id", raceIds),
      fetchAllByIn("race_results", "race_id, rank1, rank2, rank3, rank4, rank5, rank6", "race_id", raceIds),
      fetchAllByIn("race_start_timings", "race_id, boat_number, start_timing, entry_course, finish_mark, is_flying, is_late_start", "race_id", raceIds),
    ]);
    return Object.fromEntries(runsByRacer(ids, entries, { exhibitions, results, starts }));
  }).then((byId) => new Map(Object.entries(byId).map(([id, runs]) => [Number(id), runs])));
}
