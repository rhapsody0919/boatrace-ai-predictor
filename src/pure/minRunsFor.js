/**
 * 率を灰にする走数の境（率の選手差の信頼性が 0.5 に届く走数）を1か所で決める。
 *
 * 規則（data-scientist の審査、2026-12-22）: 境は n₀.₅ = p(1−p) ÷ 真の差の分散。
 *   - 測ってある指標は表の値（根拠: docs/design/racer-period-stats/analysis/display-scope.md の
 *     「最小の進入数の根拠」、docs/design/course-grid-six-boats/analysis/nigashi-makurare.md）
 *   - 測っていない指標は 30走（既定）
 *   - 率を出さず走数だけにする下限は 10走（RATE_MIN_RUNS）
 * 「6走未満」（basicInfoStats の SMALL_SAMPLE_THRESHOLD）は BOA-306 の表記に合わせただけで根拠が無い。
 * ST・モーター・回収率・進入の分布は真の差を測っていないので、この表には入れない（既定の 30走のまま）。
 */
import { SIX_BOAT_WARN_ENTRIES } from "./sixBoatCourseStats.js";

/** 率を出さず走数だけにする下限（これ未満は「n走」だけ）。display-scope.md の 10走 */
export const RATE_MIN_RUNS = 10;

/** 測っていない指標の境 */
export const DEFAULT_MIN_RUNS = 30;

// コース別の2連率。2〜4コースは 18〜19走（display-scope.md）なので多い側の 19 に置く
const TOP2_MIN_RUNS_BY_COURSE = { 1: 12, 2: 19, 3: 19, 4: 19, 5: 22, 6: 30 };

// コースを問わない指標（決まり手の率。nigashi-makurare.md の「全選手」の信頼性 0.5 に要る走数）
const FIXED_MIN_RUNS = {
  makurare: 14, // 1コースの被まくられ率
  sashi: 24, // 1コースの被差し率
  nigashi: 171, // 2コースの逃がし率
};

const BY_COURSE = {
  firstRate: SIX_BOAT_WARN_ENTRIES, // コース別の1着率
  top2Rate: TOP2_MIN_RUNS_BY_COURSE, // コース別の2連率
};

/**
 * 率を灰にする走数の境。これ未満の走数の率は灰にし、強調の対象から外す。
 * @param {"firstRate"|"top2Rate"|"makurare"|"sashi"|"nigashi"|string} metric 指標。表に無い指標は既定の 30
 * @param {number} [course] 1〜6。コース別の指標（firstRate・top2Rate）だけが使う
 * @returns {number}
 */
export function minRunsFor(metric, course) {
  if (Object.hasOwn(FIXED_MIN_RUNS, metric)) return FIXED_MIN_RUNS[metric];
  if (Object.hasOwn(BY_COURSE, metric)) return BY_COURSE[metric][course] ?? DEFAULT_MIN_RUNS;
  return DEFAULT_MIN_RUNS;
}
