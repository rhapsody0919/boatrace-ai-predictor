#!/usr/bin/env node
/**
 * 新燃料（E30）の前後で、会場の1コースの1着率・決まり手の割合・コース別の1着率が、季節をそろえて年ごとの自然な揺れを超えて
 * 変わったかを判定する（オーナーの決定 2026-12-04「先に確かめる」。設計は data/analysis/e30-fuel-venue-shift/README.md）。
 *
 * 入力: e30_b_windows.sql の結果（会場×窓の数。窓口が読み取りの役で回した物）を JSON の配列にした物
 *   [{ v, src, s, label: "post"|"y1"|"y2"|"y3"|"pre_main"|"pre_main_y1", races, nige, sashi, makuri, makurisashi, nuki, megumare,
 *      s1, w1, …, s6, w6 }]
 * 出力: 会場ごとの Δ・z・BH の判定、全国の効果、元（kb→本体）のずれの確かめ
 *
 * 使い方: node scripts/analysis/e30-fuel-venue-shift.js <入力.json> <出力.json>
 * 本番 DB には繋がない。
 */
import fs from "node:fs";

const TECHNIQUES = ["nige", "sashi", "makuri", "makurisashi", "nuki", "megumare"];
const COURSES = [1, 2, 3, 4, 5, 6];
export const BH_Q = 0.1;
/** post の窓がこれより短い会場は判定から外す（日。目安、根拠なし） */
export const MIN_POST_DAYS = 60;

const daysOf = (w) => (Date.parse(String(w.to_d).slice(0, 10)) - Date.parse(String(w.from_d).slice(0, 10))) / 864e5;

/** 指標の定義: [名前, 行から (成功, 母数)] */
export const METRICS = [
  ["course1_win", (r) => [r.w1, r.s1]],
  ...COURSES.slice(1).map((c) => [`course${c}_win`, (r) => [r[`w${c}`], r[`s${c}`]]]),
  ...TECHNIQUES.map((t) => [`tech_${t}`, (r) => [r[t], r.races]]),
];
export const PRIMARY = "course1_win";

const num = (x) => (x == null ? 0 : Number(x));

/** 割合と、その分散（二項） */
export function prop(row, metric) {
  const [k, n] = metric(row).map(num);
  if (!n) return null;
  const p = k / n;
  return { p, var: (p * (1 - p)) / n, n };
}

/** 2つの窓の差（a − b）と分散 */
export function diff(a, b) {
  if (!a || !b) return null;
  return { d: a.p - b.p, var: a.var + b.var };
}

/** 標準正規の両側の p */
export function twoSidedP(z) {
  // Abramowitz-Stegun 7.1.26 の erf の近似（誤差 1.5e-7）
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 1 - erf;
}

/** Benjamini-Hochberg。p の配列 → 棄却の配列 */
export function bh(ps, q = BH_Q) {
  const order = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]);
  let cut = -1;
  order.forEach(([p], rank) => { if (p <= ((rank + 1) / order.length) * q) cut = rank; });
  const rejected = new Array(ps.length).fill(false);
  for (let r = 0; r <= cut; r += 1) rejected[order[r][1]] = true;
  return rejected;
}

/** 自然な年の揺れ τ²（E30 の無い年の対の差の二乗から、標本の分散を引いた平均。0 で下を切る） */
export function tauSquared(placeboDiffs) {
  const xs = placeboDiffs.filter(Boolean);
  if (xs.length === 0) return 0;
  return Math.max(0, xs.reduce((s, x) => s + x.d * x.d - x.var, 0) / xs.length);
}

/**
 * @param {Array<object>} rows e30_b_windows.sql の行
 */
export function analyze(rows) {
  const byVenue = new Map();
  for (const r of rows) {
    if (!byVenue.has(r.v)) byVenue.set(r.v, { v: r.v, src: r.src, s: r.s, w: {} });
    byVenue.get(r.v).w[r.label] = r;
  }
  const venues = [...byVenue.values()].sort((a, b) => a.v - b.v);
  const metrics = {};
  for (const [name, metric] of METRICS) {
    const pr = (w) => (w ? prop(w, metric) : null);
    const placebo = venues.flatMap(({ w }) => [diff(pr(w.y1), pr(w.y2)), diff(pr(w.y2), pr(w.y3))]);
    const tau2 = tauSquared(placebo);
    // 元（kb→本体）のずれ: E30 の前で元をまたぐ年の対。全会場の重みつき平均
    const eraDiffs = venues.map(({ w }) => diff(pr(w.pre_main), pr(w.pre_main_y1))).filter(Boolean);
    const era = pooled(eraDiffs, tau2);
    const perVenue = venues.map(({ v, src, s, w }) => {
      const dd = diff(pr(w.post), pr(w.y1));
      if (!dd) return { v, src, s, n_post: 0 };
      if (daysOf(w.post) < MIN_POST_DAYS) return { v, src, s, n_post: pr(w.post).n, excluded: `post が ${MIN_POST_DAYS}日未満` };
      const z = dd.d / Math.sqrt(dd.var + tau2);
      return { v, src, s, p_post: pr(w.post).p, p_y1: pr(w.y1).p, n_post: pr(w.post).n, delta: dd.d, se: Math.sqrt(dd.var + tau2), z, p: twoSidedP(z) };
    });
    const tested = perVenue.filter((x) => x.p != null);
    const rej = bh(tested.map((x) => x.p));
    tested.forEach((x, i) => { x.bh_rejected = rej[i]; });
    metrics[name] = {
      tau: Math.sqrt(tau2),
      placebo_pairs: placebo.filter(Boolean).length,
      era_shift: era,
      pooled_official: pooled(tested.filter((x) => x.src === "official").map((x) => ({ d: x.delta, var: x.se ** 2 - tau2 })), tau2),
      pooled_all: pooled(tested.map((x) => ({ d: x.delta, var: x.se ** 2 - tau2 })), tau2),
      venues: perVenue,
    };
  }
  return { primary: PRIMARY, bh_q: BH_Q, metrics };
}

/** ランダム効果の重みつき平均と 95% 区間 */
export function pooled(diffs, tau2) {
  if (diffs.length === 0) return null;
  const ws = diffs.map((x) => 1 / (x.var + tau2));
  const sw = ws.reduce((a, b) => a + b, 0);
  const mean = diffs.reduce((s, x, i) => s + ws[i] * x.d, 0) / sw;
  const se = Math.sqrt(1 / sw);
  return { k: diffs.length, mean, se, lo: mean - 1.96 * se, hi: mean + 1.96 * se };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) throw new Error("使い方: node scripts/analysis/e30-fuel-venue-shift.js <入力.json> <出力.json>");
  const result = analyze(JSON.parse(fs.readFileSync(input, "utf8")));
  fs.writeFileSync(output, `${JSON.stringify(result, null, 2)}\n`);
  const m = result.metrics[PRIMARY];
  console.log(`1コースの1着率: τ=${(m.tau * 100).toFixed(2)}pt・元のずれ=${m.era_shift ? (m.era_shift.mean * 100).toFixed(2) : "-"}pt・全国（公式）=${m.pooled_official ? (m.pooled_official.mean * 100).toFixed(2) : "-"}pt`);
  for (const x of m.venues) if (x.p != null) console.log(`  ${x.v}(${x.src}) Δ=${(x.delta * 100).toFixed(1)}pt z=${x.z.toFixed(2)} ${x.bh_rejected ? "変わった" : ""}`);
}
