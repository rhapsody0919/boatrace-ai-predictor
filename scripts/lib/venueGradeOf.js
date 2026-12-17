/**
 * venueGradeOf.js - 会場×グレードの集計（scripts/daily/calculate-venue-grade-stats.js）で1レースを数える格（オーナー決定 2026-12-03）。
 * race_facts の行が official_grade を書いた版（rule_version >= 5、223・raceFactsKb.js の race 5）なら公式の大会の格、
 * 無ければ races.race_grade（今までと同じ値。facts が埋まった翌日の集計で直る）。DB に触れない純関数。
 */
export const OFFICIAL_GRADE_SINCE_VERSION = 5;

/**
 * @param {{ race_grade?: string|null }} race races の行
 * @param {{ official_grade?: string|null, rule_version?: number }|undefined} fact race_facts の行（無ければ undefined）
 * @returns {{ grade: string|null, fromFacts: boolean }} fromFacts は facts の格を使ったか（ログの件数）
 */
export function venueGradeOf(race, fact) {
  if (fact && fact.rule_version >= OFFICIAL_GRADE_SINCE_VERSION) {
    return { grade: fact.official_grade ?? null, fromFacts: true };
  }
  return { grade: race.race_grade ?? null, fromFacts: false };
}
