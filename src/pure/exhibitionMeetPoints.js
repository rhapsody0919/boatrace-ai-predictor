/**
 * モーターの展示タイムの推移を節ごとの平均の点にまとめる（R-141・T-13、オーナー 2026-12-07「節の平均」）。
 * 日ごとの値（その日の最初のレースの展示タイム）は気温・風・水面・乗る選手で日ごとに大きく振れ、1年分を1本の線にすると
 * 調子の向きが読めない（ファン評価 12/07）。率の推移と同じ節の単位にそろえる。
 * 節は暦の日が続いた日。番号（meet）は元データ（src/pure/motorChartView.js の exhibitionChartDataOf）が付ける
 * （モーターが走った日だけの系列なので、日が空いたら別の節。中止で日が空いた節は空いた所で切る）。
 */

/**
 * @param {Array<{date: string, meet: number, exhibition_time: number}>} rows 日ごとの値（古い順。date は MM-DD、meet は節の番号）
 * @returns {Array<{date: string, end: string, exhibition_time: number, n: number, days: Array<{date: string, exhibition_time: number}>}>}
 *   節ごとの点（古い順）。date は節の初日、end は最後の日（MM-DD）、exhibition_time はその節の日ごとの値の平均、n は日数
 */
export function exhibitionMeetPoints(rows) {
  const meets = [];
  rows.forEach((row, i) => {
    if (i === 0 || rows[i - 1].meet !== row.meet) meets.push([]);
    meets[meets.length - 1].push(row);
  });
  return meets.map((days) => ({
    date: days[0].date,
    end: days[days.length - 1].date,
    exhibition_time: days.reduce((sum, d) => sum + d.exhibition_time, 0) / days.length,
    n: days.length,
    days: days.map((d) => ({ date: d.date, exhibition_time: d.exhibition_time })),
  }));
}
