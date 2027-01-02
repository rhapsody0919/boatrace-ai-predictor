/** 「人気と実際の勝ち数」の期間の始まり。書き手（scripts/lib/racerPopularityRecordJob.js）と画面が同じ値を読む */

// 締切時の3連単オッズを取り始めた日。これより前のレースは集計の対象が無い
export const POPULARITY_FIRST_DATE = "2026-09-29";

/**
 * レースの日（YYYY-MM-DD）の前日までに集計の対象の日があるか。無いレースは期間の外で、欠けではないので画面に何も出さない
 * （始まりの日のレースも、前日までが期間の外）
 */
export const hasPopularityPeriod = (raceDate) => Boolean(raceDate) && raceDate > POPULARITY_FIRST_DATE;
