// 潮位を入れると予想が良くなるか（ΔAUC）と、画面に出す推定量を学習の期間だけで作って検証の期間に当てはまるか
// （事前登録 docs/design/data-gaps/analysis/tide-auc-prereg.md、2026-12-04）。DB に繋がない
// 使い方: node scripts/analysis/tide-effect/tide-auc.mjs <K・B の写し parsed/> <気象庁の txt のフォルダ> <出力.json> [ブートストラップの回数=200]
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { VENUE_STATION, tideAt } from "./tide-check.mjs";
import { loadTides, loadRaces, logit, stratDiff } from "./tide-check-review.mjs";

const TEST_FROM = "2024-01-01";
const TARGETS = [
  { v: 3, name: "江戸川", axis: "phase", y: "makuri" },
  { v: 16, name: "児島", axis: "tertile", y: "c1win" },
  { v: 15, name: "丸亀", axis: "tertile", y: "c1win" },
  { v: 17, name: "宮島", axis: "tertile", y: "c1win" },
];
const Z_LINE = 2.5;
const MIN_DAUC = 0.001;

const addDays = (d, k) => new Date(Date.parse(`${d}T00:00:00Z`) + k * 864e5).toISOString().slice(0, 10);
const dummies = (v, from, to) => Array.from({ length: to - from + 1 }, (_, i) => (v === from + i ? 1 : 0));

/** 同順位を平均の順位で扱う AUC */
export function auc(y, s) {
  const idx = s.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(s.length);
  for (let i = 0; i < idx.length;) {
    let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j += 1;
    for (let k = i; k <= j; k += 1) r[idx[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  let n1 = 0; let sum = 0;
  for (let i = 0; i < y.length; i += 1) if (y[i] === 1) { n1 += 1; sum += r[i]; }
  const n0 = y.length - n1;
  return (sum - (n1 * (n1 + 1)) / 2) / (n1 * n0);
}

const logloss = (y, p) => -y.reduce((s, yi, i) => { const q = Math.min(1 - 1e-9, Math.max(1e-9, p[i])); return s + (yi ? Math.log(q) : Math.log(1 - q)); }, 0) / y.length;

/** 乱数（再現のため種を固定） */
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }

const quantile = (xs, q) => { const a = [...xs].sort((x, y) => x - y); return a[Math.floor(q * a.length)]; };

export function run(archive, tideDir, B = 200) {
  const tides = loadTides(tideDir);
  const { out: races } = loadRaces(archive);
  const r = rng(20261205);
  const res = { prereg: "docs/design/data-gaps/analysis/tide-auc-prereg.md", generated_at: new Date().toISOString(), test_from: TEST_FROM, boot: B, z_line: Z_LINE, min_dauc: MIN_DAUC, venues: [] };
  for (const t of TARGETS) {
    const st = VENUE_STATION[t.v].st;
    const rows = races.filter((x) => x.v === t.v).map((x) => {
      const day = tides.get(`${st}|${x.date}`);
      const tt = tideAt(day, tides.get(`${st}|${addDays(x.date, 1)}`), x.dmin);
      return { ...x, cm: tt.cm, phase: tt.phase, y: x[t.y] };
    });
    const tr = rows.filter((x) => x.date < TEST_FROM); const te = rows.filter((x) => x.date >= TEST_FROM);
    // 3分位の境は学習の期間だけで決める（製品で前もって決める固定の値と同じ作り）
    const cut = [quantile(tr.map((x) => x.cm), 1 / 3), quantile(tr.map((x) => x.cm), 2 / 3)];
    const tert = (x) => (x.cm < cut[0] ? "low" : x.cm < cut[1] ? "mid" : "high");
    const base = (x) => [...x.x, ...dummies(x.rn, 2, 12), ...dummies(x.month, 2, 12)];
    const tideF = (x) => (t.axis === "tertile"
      ? [tert(x) === "high" ? 1 : 0, tert(x) === "low" ? 1 : 0]
      : [x.phase === "rising" ? 1 : 0, x.phase === "high" ? 1 : 0, x.phase === "low" ? 1 : 0]);
    // 問1: ΔAUC
    const f0 = logit(tr.map(base), tr.map((x) => x.y));
    const f1 = logit(tr.map((x) => [...base(x), ...tideF(x)]), tr.map((x) => x.y));
    const y = te.map((x) => x.y); const p0 = te.map((x) => f0(base(x))); const p1 = te.map((x) => f1([...base(x), ...tideF(x)]));
    const dAuc = auc(y, p1) - auc(y, p0); const dLl = logloss(y, p1) - logloss(y, p0);
    const boots = [];
    for (let b = 0; b < B; b += 1) {
      const idx = Array.from({ length: te.length }, () => Math.floor(r() * te.length));
      const yy = idx.map((i) => y[i]);
      boots.push(auc(yy, idx.map((i) => p1[i])) - auc(yy, idx.map((i) => p0[i])));
    }
    const mean = boots.reduce((a, b) => a + b, 0) / B; const sd = Math.sqrt(boots.reduce((a, b) => a + (b - mean) ** 2, 0) / (B - 1));
    const sorted = [...boots].sort((a, b) => a - b); const ci = [sorted[Math.floor(0.025 * B)], sorted[Math.ceil(0.975 * B) - 1]];
    const q1 = { n_train: tr.length, n_test: te.length, test_rate: y.reduce((a, b) => a + b, 0) / y.length, auc_base: auc(y, p0), d_auc: dAuc, d_auc_ci95: ci, d_auc_z: dAuc / sd, d_logloss: dLl };
    q1.pass = ci[0] > 0 && q1.d_auc_z >= Z_LINE && dAuc >= MIN_DAUC;
    // 問2: 推定量（層 レース番号×月、1号艇の強さの期待値を引いた残差）を学習の期間だけで当てはめ、検証の期間に当てる
    const fe = logit(tr.map((x) => x.x), tr.map((x) => x.y));
    const resid = (x) => x.y - fe(x.x);
    const grp = t.axis === "tertile" ? (x) => (tert(x) === "high" ? "a" : tert(x) === "low" ? "b" : null) : (x) => (x.phase === "rising" ? "a" : x.phase === "falling" ? "b" : null);
    const key = (x) => `${x.rn}|${x.month}`;
    const eTr = stratDiff(tr, key, grp, resid); const eTe = stratDiff(te, key, grp, resid);
    const gap = Math.abs(eTe.d - eTr.d) / Math.sqrt(eTr.se ** 2 + eTe.se ** 2);
    const q2 = { estimand: t.axis === "tertile" ? "高 − 低" : "上げ潮 − 下げ潮", cutoffs_cm_from_train: cut, train: eTr, test: eTe,
      test_ci95: [eTe.d - 1.96 * eTe.se, eTe.d + 1.96 * eTe.se], gap_z: gap };
    q2.holds = Math.sign(eTr.d) === Math.sign(eTe.d) && gap < 1.96 && (q2.test_ci95[0] > 0 || q2.test_ci95[1] < 0);
    res.venues.push({ v: t.v, name: t.name, axis: t.axis, target: t.y, q1_auc: q1, q2_out_of_period: q2 });
  }
  res.pre_race_inputs = [
    "潮位の推算（気象庁が年ごとに前もって公開。翌年分の公開の時期は未確認）",
    "B ファイルの値（1号艇の全国・当地勝率・級・モーター2連率、2〜6号艇の全国勝率）",
    "レース番号・月・初日・最終日（番組表で前もって分かる）",
    "3分位の境（学習の期間で決めた固定の値）",
  ];
  return res;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [archive, tideDir, outPath, b] = process.argv.slice(2);
  const res = run(archive, tideDir, Number(b ?? 200));
  fs.writeFileSync(outPath, `${JSON.stringify(res, null, 1)}\n`);
  for (const x of res.venues) {
    const a = x.q1_auc; const e = x.q2_out_of_period;
    console.log(`${x.name} ${x.axis}→${x.target} ΔAUC ${a.d_auc.toFixed(4)} [${a.d_auc_ci95.map((z) => z.toFixed(4)).join(", ")}] z=${a.d_auc_z.toFixed(2)} ${a.pass ? "通る" : "落ちる"} ／ 推定量 学習 ${(e.train.d * 100).toFixed(1)}±${(e.train.se * 196).toFixed(1)} 検証 ${(e.test.d * 100).toFixed(1)}±${(e.test.se * 196).toFixed(1)} gap z=${e.gap_z.toFixed(2)} ${e.holds ? "合う" : "合わない"}`);
  }
}
