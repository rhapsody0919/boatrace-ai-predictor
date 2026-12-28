/**
 * 実利用者の速さの計測（perf_start_*・perf_lcp_*）の純関数。値は ms の整数で、
 * 種類（起動か LCP か）とキャッシュの別はイベント名に入れる（GA4 のカスタム定義の登録なしで読む）。
 */

// main の JS を通信で取ったか、端末のキャッシュか。通信なら transferSize は本文の大きさ＋ヘッダ、
// キャッシュなら 0。304 の確かめはヘッダ分だけで、Chromium は本文の大きさを 0 と返す。大きさが取れないブラウザは unk
export const resourceCacheKind = (entry) => {
  if (!entry || !Number.isFinite(entry.transferSize) || !Number.isFinite(entry.encodedBodySize)) return "unk";
  if (entry.encodedBodySize === 0) return entry.transferSize > 0 ? "cache" : "unk";
  return entry.transferSize > entry.encodedBodySize ? "net" : "cache";
};

export const perfEventName = (metric, kind) => `perf_${metric}_${kind}`;

// 最初に隠れるより前の、最後の LCP の候補。隠れた後に描かれた物は、見ていた人の体感でないので除く
export const lcpValue = (entries, hiddenAt = Infinity) => {
  const last = entries.filter((e) => e.startTime < hiddenAt).at(-1);
  return last ? Math.round(last.startTime) : null;
};
