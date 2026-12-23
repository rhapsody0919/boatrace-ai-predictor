/**
 * 出走表の基本情報の「勝率の推移」に、今期の途中（当サイトの集計、racer_term_stats）を点線で足してよいレースか（案B）。
 * 集計は毎晩で「前日まで」。過去のレースに出すと、そのレースより後の成績が混ざる（AGENTS「そのレースの時点で
 * 分からない値を事前の判定に使わない」）ので、出走前のレース（レース日が今日以降）で、レース日が今期の中にあるときだけ出す。
 */
import { termStartOf } from "./racerTermProgress.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** `YYYY-MM-DD` の前日（暦の計算だけ。時刻・時差は使わない） */
export function dayBefore(date) {
  const t = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(t)) throw new Error(`dayBefore: date が YYYY-MM-DD でない: ${date}`);
  return new Date(t - DAY_MS).toISOString().slice(0, 10);
}

/**
 * 集計の最後の日（前日）。期の初日（まだ1日分も集計されていない）なら null
 * @param {string} termStart `YYYY-MM-01`
 * @param {string} today JST の `YYYY-MM-DD`
 * @returns {string|null}
 */
export function lastAggregatedDay(termStart, today) {
  const last = dayBefore(today);
  return last >= termStart ? last : null;
}

/**
 * 点線に使う今期の初日。出してはいけないレースなら null
 * - レース日が今日より前（過去のレース）: その後の成績が混ざるので出さない
 * - レース日が今期の外（次の期の日）: 今期の途中ではないので出さない
 * - 今日が期の初日: 集計がまだ無い
 * 戻すとき、集計の最後の日は必ずレース日より前（lastAggregatedDay < raceDate）
 * @param {string} raceDate `YYYY-MM-DD`
 * @param {string} today JST の `YYYY-MM-DD`
 * @returns {string|null}
 */
export function midTermStartForRace(raceDate, today) {
  if (raceDate < today) return null;
  const start = termStartOf(today);
  if (termStartOf(raceDate) !== start) return null;
  return lastAggregatedDay(start, today) === null ? null : start;
}
