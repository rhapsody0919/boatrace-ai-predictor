// 会場ページの「潮と成績」の数字（docs/design/data-gaps/analysis/tide-display.md）。推定量は data-scientist が決めた（2026-12-04）。DB に繋がない
// 推定量: 区分 c の観測の率 p_c と、同じ会場で「同じレース番号×月（前後の期間別）・同じ1号艇の強さの期待値」にそろえた比べ役 e_c = p_c − D_c、
//   D_c = mean_{i∈c}( r_i − mean_{s(i)} r )、r = y − ŷ（ŷ は潮位を含まない1号艇の強さのロジスティック、会場×前後の期間で当てる）
//   幅は会場×日のブロック・ブートストラップ（ŷ は固定）。検証済みの対比（上げ潮−下げ潮、stratDiff）も並べて出す
// 使い方: node scripts/analysis/tide-effect/tide-venue-stats.mjs <K・B の写し parsed/> <気象庁の txt> <結果.json> <表示用.json> [B=1000] [会場=干満差のある12会場]
//   表示用の JSON（public/data/tide-venue-stats.json）は会場ページが読む。太字の線は buildDisplay の注釈
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { VENUE_STATION, SPLIT, tideAt, readDays } from "./tide-check.mjs";
import { loadTides, logit, stratDiff } from "./tide-check-review.mjs";

const toMin = (hhmm) => { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + m; };
const addDays = (d, k) => new Date(Date.parse(`${d}T00:00:00Z`) + k * 864e5).toISOString().slice(0, 10);
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function strengthOf(ents, e1, b) { // tide-check-review.mjs と同じ
  const others = ents.filter((e) => e.boat_number !== 1).map((e) => e.national_win_rate ?? 0);
  return [1, e1.national_win_rate ?? 0, e1.local_win_rate || e1.national_win_rate || 0, Math.max(0, ...others),
    others.length ? others.reduce((s, z) => s + z, 0) / others.length : 0, e1.class === "A1" ? 1 : 0, /^B/.test(e1.class ?? "") ? 1 : 0,
    (e1.motor_2rate ?? 33) / 10, b.fin ? 1 : 0, (b.sd ?? 3) === 1 ? 1 : 0];
}

/** 1レースの行。外すレースは skip に数えて null（tide-check-review.mjs の raceRow と同じ規則に、まくり＋まくり差しを足した物） */
function raceRowOf(day, v, r, bmap, skip) {
  const rows = r.rows ?? []; const winners = rows.filter((x) => x.rank === 1); const c1 = rows.find((x) => x.course === 1);
  if (!winners.length) { skip.noWin++; return null; }
  if (!c1) { skip.noC1++; return null; }
  if (winners.length > 1) skip.deadHeat++;
  const b = bmap.get(`${v.venue_code}|${r.race_number}`); const ents = b?.r?.entries ?? []; const e1 = ents.find((e) => e.boat_number === 1);
  if (!b || !e1 || !b.r.deadline_time) { skip.noB1++; return null; }
  return { date: day.date, v: v.venue_code, rn: r.race_number, dmin: toMin(b.r.deadline_time), month: Number(day.date.slice(5, 7)),
    c1win: c1.rank === 1 ? 1 : 0, ...techniqueFlags(r.technique), x: strengthOf(ents, e1, b), half: day.date < SPLIT ? "前" : "後" };
}

const techniqueFlags = (t) => ({ makuri: t === "まくり" ? 1 : 0, makuri2: t === "まくり" || t === "まくり差し" ? 1 : 0 });

function loadRaces(archive, venues) {
  const out = []; const skip = { noC1: 0, noWin: 0, noB1: 0, deadHeat: 0 };
  for (const day of readDays(archive)) {
    const bmap = new Map();
    for (const v of day.b?.venues ?? []) for (const r of v.races ?? []) bmap.set(`${v.venue_code}|${r.race_number}`, { r, sd: v.series_day, fin: v.is_final_day });
    for (const v of (day.k?.venues ?? []).filter((x) => venues.includes(x.venue_code))) {
      for (const r of v.races ?? []) { const row = raceRowOf(day, v, r, bmap, skip); if (row) out.push(row); }
    }
  }
  return { out, skip };
}

const KEYS = ["c1win", "makuri", "makuri2"];
const CATS = { rising: (z) => z.phase === "rising", falling: (z) => z.phase === "falling", high: (z) => z.phase === "high", low: (z) => z.phase === "low",
  t_hi: (z) => z.tert === "hi", t_mid: (z) => z.tert === "mid", t_lo: (z) => z.tert === "lo" };
const sKey = (x) => `${x.half}|${x.rn}|${x.month}`;

/** 行の重み w（ブートストラップでの日の出現回数）を付けて D_c と p_c・p_all を出す */
function estimate(vr, w) {
  const out = {};
  for (const key of KEYS) {
    const sm = new Map(); let ya = 0, na = 0;
    vr.forEach((z, i) => { if (!w[i]) return; const r = z[key] - z[`e_${key}`]; const s = sm.get(z.sk) ?? [0, 0]; s[0] += w[i] * r; s[1] += w[i]; sm.set(z.sk, s); ya += w[i] * z[key]; na += w[i]; });
    const o = { all: ya / na };
    for (const [c, f] of Object.entries(CATS)) {
      let n = 0, y = 0, d = 0;
      vr.forEach((z, i) => { if (!w[i] || !f(z)) return; const s = sm.get(z.sk); n += w[i]; y += w[i] * z[key]; d += w[i] * ((z[key] - z[`e_${key}`]) - s[0] / s[1]); });
      o[c] = { n, p: y / n, D: d / n };
    }
    out[key] = o;
  }
  return out;
}

const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; };

export function run(archive, tideDir, B, venues) {
  const tides = loadTides(tideDir);
  const { out: races, skip } = loadRaces(archive, venues);
  const rows = races.map((x) => { const st = VENUE_STATION[x.v].st; const t = tideAt(tides.get(`${st}|${x.date}`), tides.get(`${st}|${addDays(x.date, 1)}`), x.dmin); if (!t) throw new Error(`潮位なし ${st} ${x.date}`); return { ...x, cm: t.cm, phase: t.phase, sk: sKey(x) }; });
  const res = { generated_at: new Date().toISOString(), from: rows.reduce((m, z) => (z.date < m ? z.date : m), "9"), to_exclusive: "2025-12-03", skip, B, venues: {} };
  for (const v of venues) {
    const vr = rows.filter((z) => z.v === v);
    for (const half of ["前", "後"]) { const xs = vr.filter((z) => z.half === half); for (const key of KEYS) { const f = logit(xs.map((z) => z.x), xs.map((z) => z[key])); for (const z of xs) z[`e_${key}`] = f(z.x); } }
    const s = [...vr.map((z) => z.cm)].sort((a, b) => a - b); const c1 = s[Math.floor(s.length / 3)], c2 = s[Math.floor((2 * s.length) / 3)];
    for (const z of vr) z.tert = z.cm >= c2 ? "hi" : z.cm < c1 ? "lo" : "mid";
    const point = estimate(vr, vr.map(() => 1));
    // ブートストラップ: 会場×日を復元抽出
    const days = [...new Set(vr.map((z) => z.date))]; const dIdx = new Map(days.map((d, i) => [d, i])); const ri = vr.map((z) => dIdx.get(z.date));
    const r = rng(20261204 + v); const boots = [];
    for (let b = 0; b < B; b++) { const cnt = new Array(days.length).fill(0); for (let k = 0; k < days.length; k++) cnt[Math.floor(r() * days.length)]++; boots.push(estimate(vr, ri.map((i) => cnt[i]))); }
    const o = { station: VENUE_STATION[v].st, n: vr.length, days: days.length, tertile_cuts_cm: [c1, c2], metrics: {} };
    for (const key of KEYS) {
      const m = { all: point[key].all, cats: {} };
      for (const c of Object.keys(CATS)) {
        const P = point[key][c]; const Ds = boots.map((bb) => bb[key][c].D); const raw = boots.map((bb) => bb[key][c].p - bb[key].all);
        m.cats[c] = { n: P.n, rate: P.p, raw_diff: P.p - point[key].all, raw_ci95: [q(raw, 0.025), q(raw, 0.975)], raw_ci975: [q(raw, 0.0125), q(raw, 0.9875)], adj_diff: P.D, comparator: P.p - P.D,
          ci95: [q(Ds, 0.025), q(Ds, 0.975)], ci975: [q(Ds, 0.0125), q(Ds, 0.9875)], ci999: [q(Ds, 0.0005), q(Ds, 0.9995)], se: Math.sqrt(Ds.reduce((t, z) => t + z * z, 0) / B - (Ds.reduce((t, z) => t + z, 0) / B) ** 2) };
      }
      const cb = boots.map((bb) => bb[key].rising.D - bb[key].falling.D);
      m.rise_minus_fall = { att_diff: point[key].rising.D - point[key].falling.D, ci95: [q(cb, 0.025), q(cb, 0.975)],
        validated_stratDiff: stratDiff(vr, sKey, (z) => (z.phase === "rising" ? "a" : z.phase === "falling" ? "b" : null), (z) => z[key] - z[`e_${key}`]) };
      o.metrics[key] = m;
    }
    // 学習（〜2023）と検証（2024〜）の点の値（表示の推定量が外の期間でも同じ向きか。ŷ は全期間の当て）
    o.by_period = {};
    for (const [lab, f] of [["2020-2023", (z) => z.date < "2024-01-01"], ["2024-2025", (z) => z.date >= "2024-01-01"]]) {
      const sub = vr.filter(f); const p = estimate(sub, sub.map(() => 1));
      o.by_period[lab] = Object.fromEntries(KEYS.map((k) => [k, { n: sub.length, all: p[k].all, rising: p[k].rising, falling: p[k].falling }]));
    }
    res.venues[v] = o;
  }
  return res;
}

// 事前登録の対比（上げ潮 − 下げ潮、レース番号×月・1号艇の強さでそろえた差）が Holm と外の期間を通った会場×指標
// （tide-effect.md・tide-auc.md）。予想の上積み（ΔAUC）を測った会場（tide-auc.md）
export const VALIDATED = Object.freeze({ 3: ["makuri"] });
export const AUC_MEASURED = Object.freeze([3, 15, 16, 17]);
const SHOWN = ["c1win", "makuri"];
const r1 = (x) => Math.round(x * 1000) / 10;

/**
 * 会場ページの表示用（純関数）。太字（強く見せる差）は、次の全部を満たす行だけ（data-scientist の関門、2026-12-04）:
 * (a) VALIDATED に入っている (b) 上げ潮・下げ潮とも |素の差 − そろえた差| ≤ 0.5pt で、2020〜2023・2024〜2025 の素の差が同じ向き
 * (c) その区分が 1,000 レース以上 (d) その行の素の差の 97.5% の幅が0をまたがない
 */
export function buildDisplay(res) {
  const venues = {};
  for (const [v, o] of Object.entries(res.venues)) {
    const metrics = {};
    for (const key of SHOWN) {
      const m = o.metrics[key];
      const periods = Object.values(o.by_period).map((p) => p[key]);
      const sameDir = (c) => periods.every((p) => Math.sign(p[c].p - p.all) === Math.sign(m.cats[c].raw_diff));
      const close = ["rising", "falling"].every((c) => Math.abs(m.cats[c].raw_diff - m.cats[c].adj_diff) <= 0.005);
      const gate = (VALIDATED[v] ?? []).includes(key) && close && ["rising", "falling"].every(sameDir);
      const late = o.by_period["2024-2025"][key];
      const rows = Object.fromEntries(["rising", "falling"].map((c) => {
        const z = m.cats[c];
        const bold = gate && z.n >= 1000 && (z.raw_ci975[0] > 0 || z.raw_ci975[1] < 0);
        return [c, { n: z.n, rate: r1(z.rate), diff: r1(z.raw_diff), adjDiff: r1(z.adj_diff), lateDiff: r1(late[c].p - late.all), bold }];
      }));
      metrics[key] = { n: o.n, rate: r1(m.all), rows };
    }
    venues[v] = { station: o.station, metrics, aucMeasured: AUC_MEASURED.includes(Number(v)) };
  }
  return { source: "scripts/analysis/tide-effect/tide-venue-stats.mjs", period: { from: res.from, toExclusive: res.to_exclusive }, lateFrom: "2024-01-01", venues };
}

/** 結果の JSON の小数を5桁に丸める（差分の大きさを PR の上限の内に収めるため。表示用の値は buildDisplay が丸めの前の値から作る） */
export const roundReplacer = (_k, x) => (typeof x === "number" && !Number.isInteger(x) ? Math.round(x * 1e5) / 1e5 : x);

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
const [archive, tideDir, outPath, displayPath, B, vs] = process.argv.slice(2);
const res = run(archive, tideDir, Number(B ?? 1000), (vs ?? Object.keys(VENUE_STATION).join(",")).split(",").map(Number));
fs.writeFileSync(outPath, `${JSON.stringify(res, roundReplacer)}\n`);
fs.writeFileSync(displayPath, `${JSON.stringify(buildDisplay(res))}\n`);
const pt = (x) => (x * 100).toFixed(1); const ci = (a) => `[${pt(a[0])}, ${pt(a[1])}]`;
console.log(`期間 ${res.from}〜${res.to_exclusive}(含まない) skip ${JSON.stringify(res.skip)}`);
for (const [v, o] of Object.entries(res.venues)) {
  console.log(`\n会場 ${v} 地点 ${o.station} n=${o.n} 日=${o.days} 3分位の境 ${o.tertile_cuts_cm.map((z) => z.toFixed(0))}cm`);
  for (const [key, m] of Object.entries(o.metrics)) {
    console.log(` ${key} 会場の全体 ${pt(m.all)}%  上げ−下げ ATT ${pt(m.rise_minus_fall.att_diff)} ${ci(m.rise_minus_fall.ci95)} / 検証の stratDiff ${pt(m.rise_minus_fall.validated_stratDiff.d)}±${(m.rise_minus_fall.validated_stratDiff.se * 196).toFixed(1)}`);
    for (const [lab, pp] of Object.entries(o.by_period)) { const b = pp[key]; console.log(`   [${lab}] n=${b.n} 全体 ${pt(b.all)} 上げ n=${b.rising.n} ${pt(b.rising.p)} 素${pt(b.rising.p - b.all)} そろえ${pt(b.rising.D)} | 下げ n=${b.falling.n} ${pt(b.falling.p)} 素${pt(b.falling.p - b.all)} そろえ${pt(b.falling.D)}`); }
    for (const [c, z] of Object.entries(m.cats)) console.log(`   ${c.padEnd(7)} n=${String(z.n).padStart(5)} 率 ${pt(z.rate)}% 素の差 ${pt(z.raw_diff)} 95%${ci(z.raw_ci95)} 97.5%${ci(z.raw_ci975)} | そろえた比べ役 ${pt(z.comparator)}% 差 ${pt(z.adj_diff)} 95%${ci(z.ci95)} 97.5%${ci(z.ci975)} 99.9%${ci(z.ci999)}`);
  }
}
}
