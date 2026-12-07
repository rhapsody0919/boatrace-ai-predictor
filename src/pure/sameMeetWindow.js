/**
 * 部品交換の前後の展示タイムの窓（モーターの日ごとの系列から、交換の日の前・後の日を最大 n 日）。
 * 窓は交換の日と暦の日が続いている日（同じ節・同じ選手）だけに限る。系列はモーターが走った日だけなので、
 * 単に前の3要素を取ると、節の初日の交換で前の節（別の選手・何週も前）の日が入る（ファン評価 12/07 B2-1）。
 * 中止で日が空いた節は、空いた所で切る（短い側に倒す）。
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const dayGap = (a, b) => Math.round(Math.abs(Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);

/**
 * @param {Array<{date: string}>} series 日ごとの系列（古い順、date は YYYY-MM-DD）
 * @param {number} i 交換の日の番号
 * @param {number} n 片側の最大の日数
 * @returns {{before: Array<object>, after: Array<object>}} before は古い順
 */
export function sameMeetWindow(series, i, n) {
  const before = [];
  for (let k = i - 1; k >= 0 && before.length < n && dayGap(series[k].date, series[k + 1].date) <= 1; k--) {
    before.unshift(series[k]);
  }
  const after = [];
  for (let k = i + 1; k < series.length && after.length < n && dayGap(series[k - 1].date, series[k].date) <= 1; k++) {
    after.push(series[k]);
  }
  return { before, after };
}
