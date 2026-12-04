// 審査の直し（元の tide-check.mjs は変えない）。潮位（気象庁の推算）が1コース1着率・まくりの割合に効くかを、
// (1) 層を レース番号×月 に細かく、(2) 枠1の選手の強さ（B ファイル＝レース前の値）で期待値を引いた残差で、
// (3) 日（会場×日）で束ねた SE、(4) 日付をずらした偽の潮位（プラセボ）の分布、(5) Holm で多重比較を見る。DB に繋がない
// 使い方: node scripts/analysis/tide-effect/tide-check-review.mjs <parsed/> <jma/> <出力.json> [プラセボの回数=40]
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { VENUE_STATION, FROM, TO, SPLIT, EXTREME_MIN, parseTideLine, tideAt, readDays } from "./tide-check.mjs";

const toMin = (hhmm) => { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + m; };
const addDays = (d, k) => new Date(Date.parse(`${d}T00:00:00Z`) + k * 864e5).toISOString().slice(0, 10);
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function loadTides(dir) {
  const map = new Map();
  for (const y of fs.readdirSync(dir)) for (const f of fs.readdirSync(path.join(dir, y))) {
    for (const line of fs.readFileSync(path.join(dir, y, f), "utf8").split(/\r?\n/)) {
      if (line.length < 136) continue;
      const d = parseTideLine(line);
      if (d.hourly.some((x) => x === 999)) throw new Error(`毎時の値が欠け ${d.station} ${d.date}`);
      map.set(`${d.station}|${d.date}`, d);
    }
  }
  return map;
}

/** B の1号艇の値から期待値の説明の値（レース前に分かる値だけ） */
function strengthOf(ents, e1, b) {
  const others = ents.filter((e) => e.boat_number !== 1).map((e) => e.national_win_rate ?? 0);
  return [1, e1.national_win_rate ?? 0, e1.local_win_rate || e1.national_win_rate || 0, Math.max(0, ...others),
    others.length ? others.reduce((s, z) => s + z, 0) / others.length : 0, e1.class === "A1" ? 1 : 0, /^B/.test(e1.class ?? "") ? 1 : 0,
    (e1.motor_2rate ?? 33) / 10, b.fin ? 1 : 0, (b.sd ?? 3) === 1 ? 1 : 0];
}

/** 1レースの行。外すレースは skip に数えて null */
function raceRow(day, v, r, bmap, skip) {
  const rows = r.rows ?? [];
  const winners = rows.filter((x) => x.rank === 1);
  const c1 = rows.find((x) => x.course === 1);
  if (!winners.length) { skip.noWin += 1; return null; }
  if (!c1) { skip.noC1 += 1; return null; }
  if (winners.length > 1) skip.deadHeat += 1;
  const b = bmap.get(`${v.venue_code}|${r.race_number}`);
  const ents = b?.r?.entries ?? [];
  const e1 = ents.find((e) => e.boat_number === 1);
  if (!b || !e1 || !b.r.deadline_time) { skip.noB1 += 1; return null; }
  return {
    date: day.date, v: v.venue_code, rn: r.race_number, dmin: toMin(b.r.deadline_time), month: Number(day.date.slice(5, 7)),
    c1win: c1.rank === 1 ? 1 : 0, makuri: r.technique === "まくり" ? 1 : 0, x: strengthOf(ents, e1, b),
    half: day.date < SPLIT ? "前" : "後",
  };
}

export function loadRaces(archive) {
  const out = []; const skip = { noC1: 0, noWin: 0, noB1: 0, deadHeat: 0 };
  for (const day of readDays(archive)) {
    const bmap = new Map();
    for (const v of day.b?.venues ?? []) for (const r of v.races ?? []) bmap.set(`${v.venue_code}|${r.race_number}`, { r, sd: v.series_day, fin: v.is_final_day });
    for (const v of (day.k?.venues ?? []).filter((x) => VENUE_STATION[x.venue_code])) {
      for (const r of v.races ?? []) { const row = raceRow(day, v, r, bmap, skip); if (row) out.push(row); }
    }
  }
  return { out, skip };
}

/** ロジスティック回帰（IRLS）。潮位を含まない期待値を作るだけ */
export function logit(X, y) {
  const p = X[0].length; let beta = new Array(p).fill(0);
  for (let it = 0; it < 25; it++) {
    const H = Array.from({ length: p }, () => new Array(p).fill(0)); const g = new Array(p).fill(0);
    for (let i = 0; i < X.length; i++) {
      const eta = X[i].reduce((s, z, j) => s + z * beta[j], 0); const mu = 1 / (1 + Math.exp(-eta)); const w = mu * (1 - mu);
      for (let j = 0; j < p; j++) { g[j] += X[i][j] * (y[i] - mu); for (let k = 0; k < p; k++) H[j][k] += w * X[i][j] * X[i][k]; }
    }
    for (let j = 0; j < p; j++) H[j][j] += 1e-6;
    const step = solve(H, g); beta = beta.map((b, j) => b + step[j]);
    if (Math.max(...step.map(Math.abs)) < 1e-8) break;
  }
  return (x) => 1 / (1 + Math.exp(-x.reduce((s, z, j) => s + z * beta[j], 0)));
}
function solve(A, b) {
  const n = b.length; const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}

/** 層の中の差の重みつき平均と、日で束ねた SE（線形化）。val(x) が値、grp(x) が 'a'|'b'|null */
export function stratDiff(xs, stratKey, grp, val) {
  const S = new Map();
  for (const x of xs) { const gk = grp(x); if (!gk) continue; const k = stratKey(x); if (!S.has(k)) S.set(k, { a: [], b: [] }); S.get(k)[gk].push(x); }
  let W = 0; const parts = [];
  for (const s of S.values()) {
    if (s.a.length < 5 || s.b.length < 5) continue;
    const ma = s.a.reduce((t, x) => t + val(x), 0) / s.a.length; const mb = s.b.reduce((t, x) => t + val(x), 0) / s.b.length;
    const w = (s.a.length * s.b.length) / (s.a.length + s.b.length); W += w; parts.push({ s, ma, mb, w });
  }
  if (!W) return null;
  let d = 0; const cl = new Map(); let iidV = 0;
  for (const { s, ma, mb, w } of parts) {
    d += (w * (ma - mb)) / W;
    for (const x of s.a) { const c = ((w / W) * (val(x) - ma)) / s.a.length; cl.set(`${x.v}|${x.date}`, (cl.get(`${x.v}|${x.date}`) ?? 0) + c); iidV += c * c; }
    for (const x of s.b) { const c = (-(w / W) * (val(x) - mb)) / s.b.length; cl.set(`${x.v}|${x.date}`, (cl.get(`${x.v}|${x.date}`) ?? 0) + c); iidV += c * c; }
  }
  let v = 0; for (const c of cl.values()) v += c * c;
  return { d, se: Math.sqrt(v), se_iid: Math.sqrt(iidV) };
}

const normP = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)); const q = 0.3989423 * Math.exp(-z * z / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return 2 * q; };

/** レースに締切の潮位と、日付をずらした偽の潮位（プラセボ）R 個を付ける */
function attachTides(races, tides, R) {
  const r = rng(20261204);
  const shiftOf = new Map(); // `${st}|${date}|${rep}` → 日のずれ（8〜22日、向きは乱数。表の外なら逆向き）
  const tideFor = (st, date, dmin, k) => { const d = addDays(date, k); const day = tides.get(`${st}|${d}`); return day ? tideAt(day, tides.get(`${st}|${addDays(d, 1)}`), dmin) : null; };
  const placebo = (st, x, q) => {
    const key = `${st}|${x.date}|${q}`;
    if (!shiftOf.has(key)) { const k = 8 + Math.floor(r() * 15); shiftOf.set(key, r() < 0.5 ? k : -k); }
    const k = shiftOf.get(key);
    return tideFor(st, x.date, x.dmin, k) ?? tideFor(st, x.date, x.dmin, -k);
  };
  return races.map((x) => {
    const st = VENUE_STATION[x.v].st;
    const t = tideFor(st, x.date, x.dmin, 0);
    if (!t) throw new Error(`潮位なし ${st} ${x.date}`);
    const pl = Array.from({ length: R }, (_, q) => placebo(st, x, q));
    return { ...x, cm: t.cm, phase: t.phase, pl };
  });
}

/** 期待値（潮位を含まない）。会場×期間ごとに当てる */
function fitExpectations(rows) {
  for (const v of Object.keys(VENUE_STATION).map(Number)) for (const half of ["前", "後"]) {
    const xs = rows.filter((z) => z.v === v && z.half === half);
    for (const key of ["c1win", "makuri"]) { const f = logit(xs.map((z) => z.x), xs.map((z) => z[key])); for (const z of xs) z[`e_${key}`] = f(z.x); }
  }
}

const STRATA = {
  rn_q: (x) => `${x.half}|${x.rn}|${Math.floor((x.month - 1) / 3)}`, // 元の台本と同じ
  rn_m: (x) => `${x.half}|${x.rn}|${x.month}`,
  hr_m: (x) => `${x.half}|${Math.floor(x.dmin / 60)}|${x.month}`, // 締切の時×月（朝・昼・夜の節の違いを含む）
};
const thirds = (arr) => { const s = [...arr].sort((a, b) => a - b); return [s[Math.floor(s.length / 3)], s[Math.floor((2 * s.length) / 3)]]; };

/** 会場の2軸の群の分け方（本物の潮位 g と、q 番目のプラセボ gp） */
function axesOf(vr, R) {
  const [q1, q2] = thirds(vr.map((z) => z.cm));
  const plCuts = Array.from({ length: R }, (_, q) => thirds(vr.map((z) => z.pl[q].cm)));
  const ph = (p) => (p === "rising" ? "a" : p === "falling" ? "b" : null);
  return {
    tertile: { g: (z) => (z.cm >= q2 ? "a" : z.cm < q1 ? "b" : null), gp: (z, q) => (z.pl[q].cm >= plCuts[q][1] ? "a" : z.pl[q].cm < plCuts[q][0] ? "b" : null) },
    phase: { g: (z) => ph(z.phase), gp: (z, q) => ph(z.pl[q].phase) },
  };
}

/** 1会場×1指標×1軸の結果 */
function axisResult(vr, key, g, gp, R) {
  const res = {};
  const raw = (x) => x[key]; const resid = (x) => x[key] - x[`e_${key}`];
  for (const half of ["前", "後", "全"]) {
    const h = half === "全" ? vr : vr.filter((z) => z.half === half);
    res[half] = {
      rn_q: stratDiff(h, STRATA.rn_q, g, raw), rn_m: stratDiff(h, STRATA.rn_m, g, raw), hr_m: stratDiff(h, STRATA.hr_m, g, raw),
      adj_rn_m: stratDiff(h, STRATA.rn_m, g, resid), adj_hr_m: stratDiff(h, STRATA.hr_m, g, resid),
    };
  }
  // プラセボ（偽の潮位）: 本命の推定量 adj_rn_m を全期間で
  const pls = Array.from({ length: R }, (_, q) => stratDiff(vr, STRATA.rn_m, (z) => gp(z, q), resid)?.d).filter((z) => z != null);
  const pm = pls.reduce((s, z) => s + z, 0) / pls.length; const psd = Math.sqrt(pls.reduce((s, z) => s + (z - pm) ** 2, 0) / (pls.length - 1));
  const main = res["全"].adj_rn_m;
  res.placebo = { reps: pls.length, mean: pm, sd: psd, exceed: pls.filter((z) => Math.abs(z) >= Math.abs(main.d)).length };
  const p = normP(main.d / main.se);
  const a = res["前"].adj_rn_m; const b = res["後"].adj_rn_m;
  const sameSign = Math.sign(a.d) === Math.sign(b.d); const bothGe2 = Math.abs(a.d) >= 0.02 && Math.abs(b.d) >= 0.02;
  res.check = { p, same_sign: sameSign, both_ge2: bothGe2, pooled_ge2: Math.abs(main.d) >= 0.02, old_rule: sameSign && bothGe2 };
  return { res, p, main };
}

/** Holm（48 本: 12会場×2指標×2軸、本命の推定量だけ）と、新しい通し方 */
function applyHolm(tests) {
  const sorted = [...tests].sort((a, b) => a.p - b.p); let stop = false;
  sorted.forEach((t, i) => { const adjP = Math.min(1, t.p * (sorted.length - i)); if (adjP > 0.05) stop = true; t.res.check.holm_reject = !stop; t.res.check.holm_p = adjP; });
  for (const t of tests) t.res.check.pass_new = t.res.check.holm_reject && t.res.check.same_sign && t.res.check.pooled_ge2 && Math.abs(t.res.placebo.mean) < Math.abs(t.d) / 2;
}

export function run(archive, tideDir, R = 40) {
  const tides = loadTides(tideDir);
  const { out: races, skip } = loadRaces(archive);
  const rows = attachTides(races, tides, R);
  fitExpectations(rows);
  const venues = {}; const tests = [];
  for (const v of Object.keys(VENUE_STATION).map(Number)) {
    const vr = rows.filter((z) => z.v === v);
    const axes = axesOf(vr, R);
    const o = { station: VENUE_STATION[v].st, substitute: !!VENUE_STATION[v].sub, n: vr.length };
    for (const key of ["c1win", "makuri"]) {
      o[key] = {};
      for (const [ax, { g, gp }] of Object.entries(axes)) {
        const { res, p, main } = axisResult(vr, key, g, gp, R);
        tests.push({ v, key, ax, p, d: main.d, se: main.se, res });
        o[key][ax] = res;
      }
    }
    venues[v] = o;
  }
  applyHolm(tests);
  return { from: FROM, to: TO, split: SPLIT, extreme_min: EXTREME_MIN, placebo_reps: R, races: rows.length, skip, generated_at: new Date().toISOString(), venues };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) { // 元の台本の比べ方は空白を含むパスで動かない
  const [archive, tideDir, outPath, reps] = process.argv.slice(2);
  const res = run(archive, tideDir, Number(reps ?? 40));
  fs.writeFileSync(outPath, `${JSON.stringify(res, null, 1)}\n`);
  console.log(`レース ${res.races} skip ${JSON.stringify(res.skip)}`);
  const f = (s) => (s ? `${(s.d * 100).toFixed(1)}±${(s.se * 196).toFixed(1)}` : "-");
  for (const [v, x] of Object.entries(res.venues)) for (const key of ["c1win", "makuri"]) for (const ax of ["tertile", "phase"]) {
    const r = x[key][ax];
    console.log(`${v}${x.substitute ? "*" : ""} ${key} ${ax} | 素rn_q 前${f(r["前"].rn_q)} 後${f(r["後"].rn_q)} | rn_m 全${f(r["全"].rn_m)} hr_m 全${f(r["全"].hr_m)} | 調整rn_m 前${f(r["前"].adj_rn_m)} 後${f(r["後"].adj_rn_m)} 全${f(r["全"].adj_rn_m)} iidSE ${(r["全"].adj_rn_m.se_iid * 100).toFixed(2)} | 調整hr_m 全${f(r["全"].adj_hr_m)} | プラセボ ${(r.placebo.mean * 100).toFixed(2)}±${(r.placebo.sd * 100).toFixed(2)} 超${r.placebo.exceed}/${r.placebo.reps} | holm ${r.check.holm_p.toFixed(3)} 新${r.check.pass_new ? "通" : "-"} 旧${r.check.old_rule ? "通" : "-"}`);
  }
}
