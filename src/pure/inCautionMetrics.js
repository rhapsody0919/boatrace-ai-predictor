/**
 * /accuracy のイン崩れ注意度の実績で見せる2つの値（オーナー 2026-11-30）: 1号艇の1着率と3着外の率（4着以下。
 * 転覆・失格・F・L を含む）。元は夜の in_caution_bands.py が書く {n, nonWin, out3?}。どちらも元の件数から計算する。
 */
import { wilsonInterval } from "./wilson.js";

/** 画面の並び */
export const METRICS = Object.freeze(["win", "out3"]);

/** その値に当たる件数（1着＝n − 1着を逃した数、3着外＝out3）。out3 が無い集計（古い版）は null */
export function metricCount(sums, key) {
  if (!sums) return null;
  if (key === "win") return sums.n - sums.nonWin;
  return Number.isFinite(sums.out3) ? sums.out3 : null;
}

/** 割合（0〜1）。件数が minN 未満か値が無ければ null */
export function metricRate(sums, key, minN) {
  const k = metricCount(sums, key);
  if (k === null || !sums || sums.n < minN || sums.n === 0) return null;
  return k / sums.n;
}

/** 95% のぶれ幅 [lo, hi]（0〜1）。割合を出さないときは null */
export function metricInterval(sums, key, minN) {
  if (metricRate(sums, key, minN) === null) return null;
  return wilsonInterval(metricCount(sums, key), sums.n);
}

/** 着順の内訳の並び（1着・2着・3着・イン飛び＝4着以下。転覆・失格・F・L はイン飛びに入る） */
export const PLACES = Object.freeze(["first", "second", "third", "out3"]);

/**
 * 着順の内訳の割合（0〜1、合計1）。2着・3着の件数が無い集計（古い版）か、件数が minN 未満なら null。
 * 1着は n − 1着を逃した数、イン飛びは out3。4つの件数の和が n と合わなければ null（壊れた集計を出さない）
 */
export function placeBreakdown(sums, minN) {
  if (!sums || sums.n < minN || sums.n === 0) return null;
  const { n, nonWin, second, third, out3 } = sums;
  if (![second, third, out3].every(Number.isFinite)) return null;
  const counts = [n - nonWin, second, third, out3];
  if (counts.reduce((a, b) => a + b, 0) !== n) return null;
  return counts.map((k) => k / n);
}

/** その期間の集計に3着外があるか（--full の前の公開前の検証には無い） */
export const hasOut3 = (section) => Number.isFinite(section?.base?.out3);

/**
 * 既定で開く期間（オーナー 2026-11-30）: 公開後の3つの区分がどれも minN レースにそろうまでは公開前の検証。
 * 公開前が無ければ公開後、どちらも無ければ null
 */
export function defaultTab(post, pre, minN) {
  const ready =
    post &&
    ["high", "mid", "low"].every((lv) => (post.byLevel?.[lv]?.n ?? 0) >= minN);
  if (ready || (post && !pre)) return "post";
  return pre ? "pre" : null;
}
