/**
 * /my 今日のボードの部品ごとの最小・既定・最大（列・段、PC の格子）。MyDashboard.jsx から分けた（既定の段を verify-today-sizing.js で守る）。
 */
// 今日の部品ごとの最小・既定・最大（列・段、PC の格子）。既定の段は 2026-12-23 に本番（1440px・幅638px・今日の実データ）で測った中身の高さ
// （段 = ceil((高さ + 取っ手の余白14 + 隙間12) / 52)。表は pc-default-size-measure-2026-12-23 と同じ測り）。H_MAX（16段）を超える物は 16 で止める。
// 測りの日にデータが無かった部品（0件の文だけの高さ）は測れていないので、従来の 8 段のまま（未検証: SG・G1、お気に入り選手の出走、お気に入り会場の今日、
// 水神祭、選手の今節の位置・近況ニュース・勝率の変化、会場の今節のモーター・今節の得点率）
const TODAY_SIZING = { minW: 4, minH: 5, defH: 8, maxW: 8, maxH: 16 }; // 全幅にしても中身は左に寄り右が空くので幅は8まで（visual-designer P2）
const TODAY_SIZING_BY_CARD = {
  "my.venuesToday": { minW: 6, defH: 16, maxW: 12 }, // 表。測りは19段で 16 を超える（H_MAX）。幅の撮りは未確認なので全幅まで残す
  "my.formRanking": { minW: 6, defH: 9, maxW: 12 },
  "my.todayInCaution": { defH: 5, maxH: 8 }, // 3段の帯で中身が決まっている
  "my.upcomingDeadline": { minH: 7, defH: 11 }, // 5段だと末尾の断り書きが隠れる
  "my.venueTrendToday": { defH: 16 }, // 測りは18段（H_MAX を超える）
  "my.digestNige": { defH: 16 }, // 測りは17段（H_MAX を超える）
  "my.digestMakuri": { defH: 11 },
  "my.digestNigashi": { defH: 11 },
  "my.aiOuterAlert": { defH: 14 },
  "my.aiRookie": { defH: 13 },
  "racer.courseStats": { defH: 16 }, // 測りは19段（H_MAX を超える）
  "racer.rank": { defH: 16 },
  "racer.periodTrend": { defH: 11 },
  "racer.recentRuns": { defH: 16 },
  "venue.courseFirstRate": { defH: 9 },
  "venue.technique": { defH: 7 },
  "venue.wind": { defH: 11 },
};
export const todaySizing = (card) => ({ ...TODAY_SIZING, ...TODAY_SIZING_BY_CARD[card] });
