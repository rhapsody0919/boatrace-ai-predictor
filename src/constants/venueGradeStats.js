// 会場×グレードの集計（venue_grade_boat_stats）の始まりの日。race_grade が NULL の欠損期間（2025-12-03〜2026-02-03）の後。
// 集計のバッチ（scripts/daily/calculate-venue-grade-stats.js）と画面（VenueGradeWinShare.jsx）の両方がここを読む
export const VENUE_GRADE_STATS_SINCE = "2026-02-04";
