#!/usr/bin/env node
/**
 * （SQL は同じフォルダの a_dates.sql・b_did.sql・c_placebo.sql・d_racer.sql。結果は data/analysis/e30-fuel-venue-shift/）
 * 新燃料（E30）の前後で、会場の1コースの1着率・平均 ST（主）と、コース別の1着率・決まり手（副、探索）が、
 * 季節と全国の年の変化をそろえて、年ごとの自然な揺れを超えて変わったかを判定する。あわせて、選手の2年の窓を E30 で区切るべきかを出す
 * （オーナーの決定 2026-12-04「先に確かめる」。読み物は docs/design/racer-period-stats/analysis/e30-fuel-venue-shift.md）。
 *
 * 測れるのは「E30 とその世代のモーターの組み合わせ」の効果で、燃料だけの効果ではない（会場は E30 をモーターの入れ替えに合わせて入れた）。
 *
 * 入力（窓口が読み取りの役で回した SQL の結果を JSON の配列にした物。SQL は同じフォルダ）:
 *   did.json     e30_b_did.sql     処置の会場と同じ日付の対照の会場の、窓（post・y1・pre_main・pre_main_y1）ごとの数
 *   placebo.json e30_c_placebo.sql E30 の前（kb）の24場×年（2019〜2025、4/15〜10/15）の数
 *   racer.json   e30_d_racer.sql   選手の2年の走のうち E30 の後の割合 f と、ST の標準偏差・走の数
 * 使い方: node scripts/analysis/e30-fuel-venue-shift/judge.js <入力のフォルダ> <出力.json>
 * 本番 DB には繋がない。
 */
import fs from "node:fs";
import path from "node:path";

export const BH_Q = 0.1;
/** 主の指標は2つ（Bonferroni で各 q/2） */
export const PRIMARY = ["course1_win", "avg_st"];
const T_975 = { 1: 12.706, 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571, 6: 2.447, 7: 2.365 };

const n = (x) => (x == null ? 0 : Number(x));

/** 割合（二項）。{ est, var } */
const rate = (k, total) => (n(total) > 0 ? { est: n(k) / n(total), var: (n(k) / n(total)) * (1 - n(k) / n(total)) / n(total) } : null);

/** 平均（和と2乗の和から）。{ est, var } */
export function meanOf(sum, sumsq, count) {
  const c = n(count);
  if (c < 2) return null;
  const m = n(sum) / c;
  const s2 = Math.max(0, (n(sumsq) - c * m * m) / (c - 1));
  return { est: m, var: s2 / c };
}

/** 指標: 行 → { est, var } */
export const METRICS = {
  course1_win: (r) => rate(r.w1, r.s1),
  avg_st: (r) => meanOf(r.st_sum, r.st_sumsq, r.st_n),
  ...Object.fromEntries([2, 3, 4, 5, 6].map((c) => [`course${c}_win`, (r) => rate(r[`w${c}`], r[`s${c}`])])),
  ...Object.fromEntries(["nige", "sashi", "makuri", "makurisashi", "nuki", "megumare"].map((t) => [`tech_${t}`, (r) => rate(r[t], r.races)])),
};

const sub = (a, b) => (a && b ? { est: a.est - b.est, var: a.var + b.var } : null);

/** 標準正規の両側の p（erf の近似、誤差 1.5e-7） */
export function twoSidedP(z) {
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

/**
 * 年の揺れ τ²（プラセボ）: E30 の前の年ごとに、会場の前年との差から、その年のほかの会場の差の平均を引いた残り（差の差の残り）を集め、
 * その2乗の平均から標本の分散を引く（0 で下を切る）。kb の欠けた年（その会場のレース数の中央の半分未満）は外す
 * @param {Array<object>} rows e30_c_placebo.sql の行
 * @param {(r: object) => {est: number, var: number}|null} metric
 */
export function placeboTau2(rows, metric) {
  const byV = new Map();
  for (const r of rows) {
    if (!byV.has(r.v)) byV.set(r.v, new Map());
    byV.get(r.v).set(Number(r.y), r);
  }
  const usable = new Map([...byV].map(([v, ys]) => {
    const races = [...ys.values()].map((r) => n(r.races)).sort((a, b) => a - b);
    const med = races[Math.floor(races.length / 2)];
    return [v, new Map([...ys].filter(([, r]) => n(r.races) >= med / 2))];
  }));
  const years = [...new Set(rows.map((r) => Number(r.y)))].sort();
  const res = [];
  for (const y of years.slice(1)) {
    const deltas = [...usable]
      .map(([v, ys]) => [v, ys.has(y) && ys.has(y - 1) ? sub(metric(ys.get(y)), metric(ys.get(y - 1))) : null])
      .filter(([, d]) => d);
    for (const [v, d] of deltas) {
      const others = deltas.filter(([u]) => u !== v).map(([, x]) => x);
      if (others.length === 0) continue;
      const mean = others.reduce((s, x) => s + x.est, 0) / others.length;
      const meanVar = others.reduce((s, x) => s + x.var, 0) / others.length ** 2;
      res.push((d.est - mean) ** 2 - d.var - meanVar);
    }
  }
  return { tau2: res.length ? Math.max(0, res.reduce((a, b) => a + b, 0) / res.length) : null, pairs: res.length };
}

/** ランダム効果の平均と、Hartung-Knapp の 95% 区間（自由度 k−1 の t） */
export function pooledHK(effects, tau2) {
  const k = effects.length;
  if (k === 0) return null;
  const ws = effects.map((x) => 1 / (x.var + tau2));
  const sw = ws.reduce((a, b) => a + b, 0);
  const mean = effects.reduce((s, x, i) => s + ws[i] * x.est, 0) / sw;
  if (k === 1) return { k, mean, se: Math.sqrt(1 / sw), lo: null, hi: null };
  const q = effects.reduce((s, x, i) => s + ws[i] * (x.est - mean) ** 2, 0) / (k - 1);
  // q < 1 では HK が区間を通常より狭めるので、通常の幅を下限にする
  const se = Math.sqrt(Math.max(q, 1) / sw);
  const t = T_975[k - 1] ?? 1.96;
  return { k, mean, se, lo: mean - t * se, hi: mean + t * se };
}

/** 差の差: (処置 post − 処置 base) − (対照 post − 対照 base) */
function didOf(cells, tv, metric, post = "post", base = "y1") {
  const g = (label, grp) => cells.find((r) => r.tv === tv && r.label === label && r.grp === grp);
  const [tp, tb, cp, cb] = [g(post, "treated"), g(base, "treated"), g(post, "control"), g(base, "control")];
  if (!tp || !tb || !cp || !cb) return null;
  return sub(sub(metric(tp), metric(tb)), sub(metric(cp), metric(cb)));
}

/**
 * 選手の窓を区切るかの線（平均二乗誤差）: 区切ると得なのは |Δ| > SE_full / √(f(1−f)) のときだけ（data-scientist の審査、12/4）。
 * 区間の端が線より下なら「区切らない」、区間が0を外れ平均が線を超えれば「区切る」、ほかは「判定不能」
 */
export function splitVerdict(pooled, seFull, f) {
  if (!pooled || pooled.lo == null || !(f > 0 && f < 1)) return "判定不能";
  const line = seFull / Math.sqrt(f * (1 - f));
  const upper = Math.max(Math.abs(pooled.lo), Math.abs(pooled.hi));
  if (upper < line) return "区切らない";
  if ((pooled.lo > 0 || pooled.hi < 0) && Math.abs(pooled.mean) > line) return "区切る";
  return "判定不能";
}

export function analyze({ did, placebo, racer }) {
  const venues = [...new Map(did.map((r) => [r.tv, { v: r.tv, src: r.src, s: String(r.s).slice(0, 10) }])).values()]
    .sort((a, b) => a.v - b.v);
  const official = venues.filter((x) => x.src === "official");
  const out = { primary: PRIMARY, bh_q: BH_Q, metrics: {} };
  for (const [name, metric] of Object.entries(METRICS)) {
    const isPrimary = PRIMARY.includes(name);
    const pl = isPrimary ? placeboTau2(placebo, metric) : { tau2: null, pairs: 0 };
    const tau2 = pl.tau2 ?? 0;
    const per = venues.map(({ v, src, s }) => {
      const d = didOf(did, v, metric);
      if (!d) return { v, src, s, did: null };
      const se = Math.sqrt(d.var + tau2);
      return { v, src, s, did: d.est, se, z: d.est / se, p: twoSidedP(d.est / se) };
    });
    // 族は公式の6場だけ（試しの2場は感度の確かめとして別に読む）
    const fam = per.filter((x) => x.src === "official" && x.p != null);
    bh(fam.map((x) => x.p), isPrimary ? BH_Q / 2 : BH_Q).forEach((r, i) => { fam[i].changed = r; });
    const eraCheck = official.map(({ v }) => didOf(did, v, metric, "pre_main", "pre_main_y1")).filter(Boolean);
    // 感度: E30 の前の冬の窓の差の差（元をまたぐ・処置と対照の前からの差）を引いた残り（3重の差。冬と夏で前からの差が同じと置く）
    const netOfPre = official.map(({ v }) => sub(didOf(did, v, metric), didOf(did, v, metric, "pre_main", "pre_main_y1"))).filter(Boolean);
    out.metrics[name] = {
      kind: isPrimary ? "主" : "副（探索。τ なし。決まり手の割合は合計が1で検定どうしがつながる）",
      tau: pl.tau2 == null ? null : Math.sqrt(pl.tau2),
      placebo_pairs: pl.pairs,
      pooled_official: pooledHK(fam.map((x) => ({ est: x.did, var: x.se ** 2 - tau2 })), tau2),
      era_check_pooled: pooledHK(eraCheck, tau2),
      net_of_pre_pooled: pooledHK(netOfPre, 2 * tau2),
      venues: per,
    };
  }
  const r = racer?.[0];
  if (r) {
    const f = n(r.f_med);
    const seSt = n(r.st_sd_med) / Math.sqrt(n(r.st_n_med));
    const seC1 = n(r.n1_med) > 0 ? Math.sqrt(0.25 / n(r.n1_med)) : null;
    out.racer_window = {
      f_med: f,
      f_p90: n(r.f_p90),
      avg_st: {
        se_full: seSt,
        line: seSt / Math.sqrt(f * (1 - f)),
        verdict: splitVerdict(out.metrics.avg_st.pooled_official, seSt, f),
        verdict_net_of_pre: splitVerdict(out.metrics.avg_st.net_of_pre_pooled, seSt, f),
      },
      course1_win: seC1 == null
        ? null
        : { se_full: seC1, line: seC1 / Math.sqrt(f * (1 - f)), verdict: splitVerdict(out.metrics.course1_win.pooled_official, seC1, f) },
    };
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dir, output] = process.argv.slice(2);
  if (!dir || !output) throw new Error("使い方: node scripts/analysis/e30-fuel-venue-shift/judge.js <入力のフォルダ> <出力.json>");
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  const result = analyze({ did: read("did.json"), placebo: read("placebo.json"), racer: read("racer.json") });
  fs.writeFileSync(output, `${JSON.stringify(result, null, 2)}\n`);
  for (const name of PRIMARY) {
    const m = result.metrics[name];
    const p = m.pooled_official;
    const q = m.net_of_pre_pooled;
    console.log(`  前からの差を引いた残り ${q?.mean.toFixed(4)} [${q?.lo?.toFixed(4)}, ${q?.hi?.toFixed(4)}]`);
    console.log(`${name}: τ=${m.tau?.toFixed(4)}（プラセボ ${m.placebo_pairs}）・公式6場の差の差 ${p?.mean.toFixed(4)} [${p?.lo?.toFixed(4)}, ${p?.hi?.toFixed(4)}]`);
    for (const x of m.venues) if (x.did != null) console.log(`  ${x.v}(${x.src}) ${x.did.toFixed(4)} z=${x.z.toFixed(2)}${x.changed ? " 変わった" : ""}`);
  }
  console.log("選手の窓:", JSON.stringify(result.racer_window));
}
