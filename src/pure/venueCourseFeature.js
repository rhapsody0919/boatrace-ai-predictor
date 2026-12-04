/**
 * 会場ページのコース別の節の「24場中の順位・同じ水面で近い会場・記事」を組む
 * （会場×特徴の2〜3、モックはオーナー承認 2026-12-04）。値は静的な値（venueSummaryStats・venueWaterProfiles）だけ。
 *
 * - 順位は1コースだけ。2〜6コースは偶然の幅で±4〜8位入れ替わるため出さない
 *   （data/analysis/venue-summary-stats/rank-uncertainty.json、#4297）
 * - 順位は表に出す値（小数1桁に丸めた率）で数える。丸めた値が同じ会場は同率
 * - 近い会場: 水質と干満差が同じで、1コースの1着率の差が NEAR_PT 以内。差の小さい順に最大 MAX_NEAR
 * - 記事: その会場の水面と風の記事（id に wind を含む）。無ければ会場ガイド（venue-<blogId>）
 */

/** 1コースの1着率の差の上限（pt）。目安（根拠なし、オーナー承認 2026-12-04） */
export const NEAR_PT = 3;
export const MAX_NEAR = 3;

const course1Rate = (venue) =>
  venue?.courses.find((c) => c.course === 1)?.rate ?? null;
const rounded = (rate) => Math.round(rate * 10);

/**
 * @param {Record<string, {courses: {course: number, rate: number}[]}>} venues
 * @param {number} code
 * @returns {{rank: number, tied: boolean, total: number} | null}
 */
export function venueCourse1Rank(venues, code) {
  const own = course1Rate(venues[code]);
  if (own == null) return null;
  const all = Object.values(venues)
    .map(course1Rate)
    .filter((r) => r != null)
    .map(rounded);
  return {
    rank: 1 + all.filter((r) => r > rounded(own)).length,
    tied: all.filter((r) => r === rounded(own)).length > 1,
    total: all.length,
  };
}

/**
 * @param {Record<string, {courses: {course: number, rate: number}[]}>} venues
 * @param {Record<string, {waterType: string, tidal: boolean}>} profiles
 * @param {number} code
 * @returns {{code: number, rate: number}[]}
 */
export function nearVenuesByWater(venues, profiles, code) {
  const own = course1Rate(venues[code]);
  const water = profiles[code];
  if (own == null || !water) return [];
  return Object.keys(profiles)
    .map(Number)
    .filter((k) => k !== code)
    .filter(
      (k) =>
        profiles[k].waterType === water.waterType &&
        profiles[k].tidal === water.tidal,
    )
    .map((k) => ({ code: k, rate: course1Rate(venues[k]) }))
    .filter((v) => v.rate != null && Math.abs(v.rate - own) <= NEAR_PT)
    .sort(
      (a, b) =>
        Math.abs(a.rate - own) - Math.abs(b.rate - own) || a.code - b.code,
    )
    .slice(0, MAX_NEAR);
}

/**
 * @param {{id: string}[]} posts - その会場の場別攻略の記事（selectVenueGuideArticles の結果）
 * @param {string | null} blogId - getVenueBlogId の値（kiryu 等）
 * @returns {{id: string, kind: "wind" | "guide"} | null}
 */
export function venueFeatureArticle(posts, blogId) {
  const wind = posts.find((p) => p.id.includes("wind"));
  if (wind) return { id: wind.id, kind: "wind" };
  const guide = blogId && posts.find((p) => p.id === `venue-${blogId}`);
  return guide ? { id: guide.id, kind: "guide" } : null;
}
