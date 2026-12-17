/**
 * 選手ページの「全選手の中の順位」の画面用の組み立て（純関数。承認 2026-12-16 の案A）。
 * 順位・幅の計算の本体は src/pure/racerRank.js。ここは「分布の棒・本人の位置・幅の帯」を 0〜1（右が上位）にそろえる。
 * 軸は全員の値の 1〜99% 点の間（外れ値で棒がつぶれないため。目安・根拠なし）。
 */
import {
  RANK_METRICS,
  listedEntries,
  rankInterval,
  rankOf,
} from "./racerRank.js";

export const DIST_BINS = 32;

const quantile = (sorted, q) =>
  sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];

/**
 * @param {keyof typeof RANK_METRICS} key
 * @param {object[]} rows racer_period_stats の行（全選手）
 * @param {number} racerId
 * @returns {null | {rank:number, tied:number, of:number, topPercent:number,
 *   interval:{low:number, high:number}|null, value:number, n:number,
 *   bars:number[], dot:number, band:{left:number,width:number}|null, median:number}}
 *   本人が足切りの線に届かない・値が無いときは null。位置は 0〜1（1 が最も良い側）
 */
export function buildRankView(key, rows, racerId, { iterations } = {}) {
  const entries = listedEntries(key, rows);
  const rank = rankOf(key, entries, racerId);
  if (!rank.listed) return null;
  const { better } = RANK_METRICS[key];
  const me = entries.find((e) => e.racerId === racerId);
  const asc = entries.map((e) => e.value).sort((a, b) => a - b);
  const sortedBest = better === "max" ? [...asc].reverse() : asc; // 良い側が先頭
  const lo = quantile(asc, 0.01);
  const hi = quantile(asc, 0.99);
  const span = hi - lo || 1;
  const pos = (v) => {
    const p = Math.min(1, Math.max(0, (v - lo) / span));
    return better === "max" ? p : 1 - p;
  };
  const counts = new Array(DIST_BINS).fill(0);
  for (const e of entries) counts[Math.min(DIST_BINS - 1, Math.floor(pos(e.value) * DIST_BINS))] += 1;
  const peak = Math.max(...counts);
  const interval = rankInterval(key, entries, racerId, iterations ? { iterations } : {});
  // 幅（順位の区間）を値の軸に直す: 良い側から数えた順位の値の位置
  const valueAtRank = (r) => sortedBest[Math.min(sortedBest.length, Math.max(1, r)) - 1];
  let band = null;
  if (interval) {
    const [a, b] = [pos(valueAtRank(interval.low)), pos(valueAtRank(interval.high))];
    band = { left: Math.min(a, b), width: Math.abs(a - b) };
  }
  return {
    ...rank,
    interval,
    value: me.value,
    n: me.n,
    bars: counts.map((c) => c / peak),
    dot: pos(me.value),
    band,
    median: pos(quantile(asc, 0.5)),
  };
}
