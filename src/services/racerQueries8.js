// 選手の走ごとの行の取得（推移の図の1走1点。T-27 展示タイム・T-24 展示ST と本番ST）。領域: racer
import { supabase } from "./supabaseClient";
import { fetchAllByIn, withCache } from "./core.js";
import { runRowsOf } from "../pure/racerRunRows.js";
import { raceWindowStart } from "../pure/raceId.js";
import { exhibitionRanksOfRace } from "../pure/exhibitionReliability.js";

/**
 * 指定選手の直近90日の走ごとの展示タイム（T-27。日平均の図を、走ごとの実際の値の図へ作り直す。
 * オーナー 2026-11-30「事実として、時系列で表現できるものは表現したい。」）。
 * 1走1行で、日付・会場・R・艇番・進入・着順・展示タイム。展示タイムの無い走は入れない。
 * 今の日平均の図（getExhibitionTimeTrend）は変えない。取得の失敗は throw する（データなしにしない）
 */
export function getExhibitionTimeRuns(racerId) {
  return withCache(`exhibition-time-runs-v2-${racerId}`, async () => {
    const since = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
    // 失敗は client の throwOnError で例外になり、そのまま上へ（ADR-0069）
    const { data: entries } = await supabase
      .from("race_entries")
      .select("race_id, boat_number")
      .eq("racer_id", racerId)
      .gte("race_id", since)
      .order("race_id");
    const raceIds = (entries ?? []).map((e) => e.race_id);
    if (raceIds.length === 0) return [];
    const [exhibitions, results, starts] = await Promise.all([
      fetchAllByIn("exhibition_data", "race_id, boat_number, exhibition_time", "race_id", raceIds),
      fetchAllByIn("race_results", "race_id, rank1, rank2, rank3, rank4, rank5, rank6", "race_id", raceIds),
      fetchAllByIn("race_start_timings", "race_id, boat_number, start_timing, entry_course, finish_mark, is_flying", "race_id", raceIds),
    ]);
    const timeBy = new Map(exhibitions.map((e) => [`${e.race_id}-${e.boat_number}`, e.exhibition_time]));
    const timeOf = (e) => timeBy.get(`${e.race_id}-${e.boat_number}`);
    const timed = entries.filter((e) => timeOf(e) != null);
    // 同じレースの6艇の展示タイムから、その走の展示の順位（推移の図の着順の点と3着以内率の札に使う）
    const timesByRace = new Map();
    for (const e of exhibitions) {
      if (!timesByRace.has(e.race_id)) timesByRace.set(e.race_id, new Map());
      timesByRace.get(e.race_id).set(e.boat_number, e.exhibition_time == null ? null : Number(e.exhibition_time));
    }
    return runRowsOf(timed, { results, starts }).map((r) => ({
      ...r,
      exhibitionTime: Number(timeBy.get(`${r.raceId}-${r.boatNumber}`)),
      exhibitionRank: exhibitionRanksOfRace(timesByRace.get(r.raceId) ?? new Map()).get(r.boatNumber) ?? null,
    }));
  });
}

/**
 * 指定選手の直近90日の走ごとの展示ST と本番ST（T-24。「ズレ」の日平均を、1走ごとの2つの実際の値へ作り直す）。
 * 1走1行で、日付・会場・R・艇番・進入・着順・展示ST・本番ST・F。展示ST の無い走は入れない。
 * 本番の F・出遅れ（L）は本番ST を null にし actualFlag に印を持つ（値を線に混ぜない）。展示の F・L も同じく
 * exhibitionSt を null、exhibitionFlag に印（展示の F でも start_timing は正の数で入る。pre-race-full-fields/plan.md）。
 * 展示の start_flag は 2026-09 より前の走ではそろっていない（その走の F は区別できない）。取得の失敗は throw する
 */
export function getStRuns(racerId, raceId) {
  return withCache(`st-runs-${racerId}-${raceId ?? ""}`, async () => {
    // 起点はレースの日。今日から数えると、90日より前のレースを開いたとき走が1つも残らない
    const since = raceWindowStart(raceId, 90);
    // 失敗は client の throwOnError で例外になり、そのまま上へ（ADR-0069）
    const query = supabase
      .from("race_entries")
      .select("race_id, boat_number")
      .eq("racer_id", racerId)
      .gte("race_id", since)
      .order("race_id");
    // 上限もレースで切る（古いレースは今日までだと1000行を超えうる）
    const { data: entries } = await (raceId ? query.lt("race_id", raceId) : query);
    const raceIds = (entries ?? []).map((e) => e.race_id);
    if (raceIds.length === 0) return [];
    const [exhibitions, results, starts] = await Promise.all([
      fetchAllByIn("exhibition_data", "race_id, boat_number, start_timing, start_flag", "race_id", raceIds),
      fetchAllByIn("race_results", "race_id, rank1, rank2, rank3, rank4, rank5, rank6", "race_id", raceIds),
      fetchAllByIn("race_start_timings", "race_id, boat_number, start_timing, entry_course, finish_mark, is_flying, is_late_start", "race_id", raceIds),
    ]);
    const key = (r) => `${r.race_id}-${r.boat_number}`;
    const exBy = new Map(exhibitions.map((e) => [key(e), e]));
    const lateBy = new Set(starts.filter((s) => s.is_late_start === true).map(key));
    const timed = entries.filter((e) => exBy.get(key(e))?.start_timing != null);
    return runRowsOf(timed, { results, starts }).map((r) => {
      const k = `${r.raceId}-${r.boatNumber}`;
      const ex = exBy.get(k);
      const actualFlag = r.isFlying ? "F" : lateBy.has(k) ? "L" : null;
      const exhibitionFlag = ex.start_flag ?? null;
      return {
        ...r,
        exhibitionSt: exhibitionFlag ? null : Number(ex.start_timing),
        exhibitionFlag,
        actualSt: actualFlag ? null : r.startTiming,
        actualFlag,
        flying: r.isFlying,
      };
    });
  });
}
