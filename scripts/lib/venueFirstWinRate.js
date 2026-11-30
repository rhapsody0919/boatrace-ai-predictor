/**
 * 会場別の1号艇勝率（直近N日）の集計（BOA-303）。
 * scripts/maintenance/update-venue-stats.js が venues.avg_first_win_rate と
 * avg_first_win_rate_race_count に保存し、分析ツールの「1号艇勝率ランキング」は保存値を読む。
 *
 * 元は race_facts（ADR-0113、#3588 §7 のレーン F）。古い読み（races と race_results の入れ子）と同じ形に
 * firstWinRacesFromFacts で詰め替え、数え方は変えない（verify-venue-first-win-rate-from-facts.js が前後の一致を見る）。
 *
 * 母数から外すもの: 結果の行が無い、不成立（race_status='no_race'。旧フラグ is_no_race は全行 false で
 * 効かない、078）、rank1 が NULL（中止・未確定）。返還（partial_refund）は着順が有効なので数える。
 */
import { isNoRaceResult } from "./raceOutcomeFilters.js";

/**
 * @param {Array<{venue_code: number, race_results: object|object[]|null}>} races
 * @returns {Map<number, {raceCount: number, firstWins: number}>}
 */
export function aggregateFirstWinRate(races) {
  const byVenue = new Map();
  for (const race of races || []) {
    const result = Array.isArray(race.race_results)
      ? race.race_results[0]
      : race.race_results;
    if (!result || isNoRaceResult(result) || result.rank1 == null) continue;
    const v = byVenue.get(race.venue_code) ?? { raceCount: 0, firstWins: 0 };
    v.raceCount += 1;
    if (result.rank1 === 1) v.firstWins += 1;
    byVenue.set(race.venue_code, v);
  }
  return byVenue;
}

/**
 * race_facts の行 → aggregateFirstWinRate の入力の形。has_result が偽（race_results.rank1 が整数でない・行が無い）は
 * 結果なしとして null、着の1番目は finish_order[1]（race_results.rank1 のまま、raceFactsMain.js resultColumns）
 * @param {Array<{venue_code: number, has_result: boolean, finish_order: Array<number|null>|null, race_status: string|null}>} rows
 */
export function firstWinRacesFromFacts(rows) {
  return (rows || []).map((r) => ({
    venue_code: r.venue_code,
    race_results: r.has_result
      ? { rank1: r.finish_order?.[0] ?? null, race_status: r.race_status }
      : null,
  }));
}

/**
 * facts が窓を埋めているかの歯止め。race_facts の行が races より少なければ（Cron が止まった・夜の埋め直しが
 * 済んでいない・窓まるごと書けなかった）、小さい母数の値や全会場の NULL を「成功」として保存しないよう throw する
 * @param {{ racesCount: number|null, factsCount: number|null, since: string }} counts
 */
export function assertFactsCoverWindow({ racesCount, factsCount, since }) {
  if (!Number.isInteger(racesCount) || !Number.isInteger(factsCount)) {
    throw new Error(
      `件数が読めない（races ${racesCount}・race_facts ${factsCount}、${since}〜）`,
    );
  }
  if (factsCount === 0 || factsCount < racesCount) {
    throw new Error(
      `race_facts が窓を埋めていない（${since}〜: races ${racesCount} 件・race_facts ${factsCount} 件）。race_facts_main の Cron と夜の埋め直しを確かめる`,
    );
  }
}
