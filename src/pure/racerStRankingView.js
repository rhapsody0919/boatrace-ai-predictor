/**
 * スタートの速さランキングの画面用の純関数（軸・帯の位置・値の文字・全艇の平均）。
 * 計算の本体は src/pure/racerStRanking.js。軸の端は目安（根拠なし）で、全員で同じ軸にする（承認 2026-12-11 のモック v2）。
 */

/** 指標ごとの軸。平均ST は小さいほど速いので反転する（reversed）。ticks は目盛りの値 */
export const RANKING_AXES = Object.freeze({
  top: { min: 0, max: 0.7, reversed: false, ticks: [0, 0.2, 0.4, 0.6] },
  st: { min: 0.05, max: 0.25, reversed: true, ticks: [0.1, 0.15, 0.2] },
  rel: { min: -0.06, max: 0.08, reversed: false, ticks: [-0.04, 0, 0.04] },
});

/** 値を軸の端に収めて、左端からの位置（0〜100）にする。反転の軸は小さい値が右 */
export function axisPercent(value, axis) {
  const clamped = Math.min(axis.max, Math.max(axis.min, value));
  const p = ((clamped - axis.min) / (axis.max - axis.min)) * 100;
  return axis.reversed ? 100 - p : p;
}

/** 帯（95%の幅）の左端と幅（%）。区間が無ければ null。反転でも左が小さい位置になる */
export function bandSpan(interval, axis) {
  if (!interval) return null;
  const [a, b] = interval.map((v) => axisPercent(v, axis));
  return { left: Math.min(a, b), width: Math.abs(a - b) };
}

/** 載せた行全体の「全艇の平均」（ぶれ幅の基準線）。top・st は件数で重みを付けた平均、rel は 0（相手の平均との差なので） */
export function fieldAverage(rows, metric) {
  if (metric === "rel") return 0;
  const key = metric === "top" ? "top_count" : "st_sum";
  const sum = rows.reduce((s, r) => s + Number(r[key]), 0);
  const n = rows.reduce((s, r) => s + Number(r.ranked_runs), 0);
  return n > 0 ? sum / n : null;
}

/** 値の文字（トップスタート率 57.3%、平均ST 0.106、相手との差 0.047秒速い／遅い） */
export function formatMetric(metric, value) {
  if (value === null || !Number.isFinite(value)) return "—";
  if (metric === "top") return `${(value * 100).toFixed(1)}%`;
  if (metric === "st") return value.toFixed(3);
  const abs = Math.abs(value).toFixed(3);
  if (Number(abs) === 0) return "0.000秒（同じ）";
  return value > 0 ? `${abs}秒速い` : `${abs}秒遅い`;
}

/** 軸の目盛りの文字 */
export function formatTick(metric, value) {
  if (metric === "top") return `${Math.round(value * 100)}%`;
  if (metric === "st") return value.toFixed(2);
  return value === 0 ? "0" : `${value > 0 ? "+" : "−"}${Math.abs(value).toFixed(2)}`;
}

/** 名前・登録番号の入力で絞る（空白を除いて比べる。登録番号は前方一致） */
export function matchesRankingQuery(item, name, query) {
  const q = query.replace(/\s+/g, "");
  if (q === "") return true;
  if (/^\d+$/.test(q)) return String(item.racerId).startsWith(q);
  return (name ?? "").replace(/\s+/g, "").includes(q);
}
