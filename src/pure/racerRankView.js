/**
 * 選手ページの「全選手の中の順位」の画面用の組み立て（純関数。承認 2026-12-16 の案A）。
 * 順位・幅の計算の本体は src/pure/racerRank.js。ここは「分布の棒・本人の位置・幅の帯」を 0〜1（1 が最も良い側）にそろえる。
 * 向き: ここでは良い側を 1（右）で返す。画面は左が1位なので、左右の反転は RacerRankSection.jsx の Strip の1か所だけで行う（ここでは反転しない。二重に反転しない）。
 * 軸は全員の値の 1〜99% 点の間（外れ値で棒がつぶれないため。目安・根拠なし）。
 */
import {
  RANK_METRICS,
  listedEntries,
  rankInterval,
  rankOf,
} from "./racerRank.js";

export const DIST_BINS = 32; // 棒の本数の上限（刻みが粗い指標は刻みごとに減らす）

/**
 * 値を軸の上の位置（0〜1、1 が最も良い側）にする。軸の外は端に寄せる。軸は buildRankView が返す axis
 * @param {{lo:number, hi:number, better:"max"|"min"}} axis
 * @param {number} v
 */
export function axisPos(axis, v) {
  const span = axis.hi - axis.lo || 1;
  const p = Math.min(1, Math.max(0, (v - axis.lo) / span));
  return axis.better === "max" ? p : 1 - p;
}

const quantile = (sorted, q) =>
  sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];

/**
 * @param {keyof typeof RANK_METRICS} key
 * @param {object[]} rows racer_period_stats の行（全選手）
 * @param {number} racerId
 * @returns {null | {rank:number, tied:number, of:number, topPercent:number,
 *   interval:{low:number, high:number}|null, value:number, n:number,
 *   bars:number[], dot:number, band:{left:number,width:number}|null, median:number,
 *   axis:{lo:number, hi:number, better:"max"|"min"}}}
 *   本人が足切りの線に届かない・値が無いときは null。位置は 0〜1（1 が最も良い側。画面に出すときは Strip が反転して左を1位にする）
 */
export function buildRankView(key, rows, racerId, { iterations } = {}) {
  const entries = listedEntries(key, rows);
  const rank = rankOf(key, entries, racerId);
  if (!rank.listed) return null;
  const { better, digits } = RANK_METRICS[key];
  const me = entries.find((e) => e.racerId === racerId);
  const asc = entries.map((e) => e.value).sort((a, b) => a - b);
  const sortedBest = better === "max" ? [...asc].reverse() : asc; // 良い側が先頭
  const lo = quantile(asc, 0.01);
  const hi = quantile(asc, 0.99);
  const span = hi - lo || 1;
  const axis = { lo, hi, better };
  const pos = (v) => axisPos(axis, v);
  // 値の刻み（画面に出す桁）が粗い指標（平均STは0.01刻み）は、刻みごとに1本にする（空の棒が歯抜けに見えない）
  const step = 10 ** -digits;
  const stepped = Math.round(span / step) + 1;
  const nBins = Math.min(DIST_BINS, Math.max(1, stepped));
  const binOf = (v) => (stepped <= DIST_BINS ? Math.round(pos(v) * (nBins - 1)) : Math.min(nBins - 1, Math.floor(pos(v) * nBins)));
  const counts = new Array(nBins).fill(0);
  for (const e of entries) counts[binOf(e.value)] += 1;
  const peak = Math.max(...counts);
  const raw = rankInterval(key, entries, racerId, iterations ? { iterations } : {});
  // 幅は今の順位を必ず含める（全員を同時に振り直すので、1位の選手の幅が2位からになることがある。ファン評価 2026-12-17）
  const interval = raw && { low: Math.min(raw.low, rank.rank), high: Math.max(raw.high, rank.rank) };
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
    axis,
  };
}
