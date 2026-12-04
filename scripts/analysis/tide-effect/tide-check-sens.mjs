// 審査の感度: 潮の時刻のずれ（会場が地点より遅れる分）と、満潮・干潮の窓の幅を変えて、調整した層の差（全期間）を見る。DB に繋がない
// 使い方: node scripts/analysis/tide-effect/tide-check-sens.mjs <parsed/> <jma/>
import { pathToFileURL } from "node:url";
import { VENUE_STATION } from "./tide-check.mjs";
import { loadTides, loadRaces, logit, stratDiff } from "./tide-check-review.mjs";

const addDays = (d, k) => new Date(Date.parse(`${d}T00:00:00Z`) + k * 864e5).toISOString().slice(0, 10);
/** 締切 minute に lag 分を引いた時刻の潮位と位相（窓 win 分）。日をまたぐときは前後の日を引く */
function tideLag(tides, st, date, minute, lag, win) {
  let m = minute - lag; let d = date;
  if (m < 0) { m += 1440; d = addDays(date, -1); }
  const day = tides.get(`${st}|${d}`); const next = tides.get(`${st}|${addDays(d, 1)}`); const prev = tides.get(`${st}|${addDays(d, -1)}`);
  const h = Math.floor(m / 60); const a = day.hourly[h]; const b = h < 23 ? day.hourly[h + 1] : next.hourly[0];
  const cm = a + ((b - a) * (m - h * 60)) / 60;
  const ext = (k) => [...(prev?.[k] ?? []).map((t) => t - 1440), ...day[k], ...(next?.[k] ?? []).map((t) => t + 1440)];
  const near = (ts) => ts.some((t) => Math.abs(t - m) <= win);
  const phase = near(ext("highs")) ? "high" : near(ext("lows")) ? "low" : b > a ? "rising" : "falling";
  return { cm, phase };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [archive, tideDir] = process.argv.slice(2);
  const tides = loadTides(tideDir); const { out: races } = loadRaces(archive);
  for (const v of Object.keys(VENUE_STATION).map(Number)) for (const half of ["前", "後"]) {
    const xs = races.filter((z) => z.v === v && z.half === half);
    for (const key of ["c1win", "makuri"]) { const f = logit(xs.map((z) => z.x), xs.map((z) => z[key])); for (const z of xs) z[`e_${key}`] = f(z.x); }
  }
  const sk = (x) => `${x.half}|${x.rn}|${x.month}`;
  const f = (s) => (s ? `${(s.d * 100).toFixed(1)}±${(s.se * 196).toFixed(1)}` : "-");
  for (const v of [3, 15, 16, 17, 18, 22, 19]) {
    const vr = races.filter((z) => z.v === v); const st = VENUE_STATION[v].st;
    for (const lag of [-60, 0, 30, 60, 90, 120]) for (const win of [0, 30, 60]) {
      if (win !== 30 && lag !== 0) continue;
      for (const z of vr) Object.assign(z, tideLag(tides, st, z.date, z.dmin, lag, win));
      const s = [...vr.map((z) => z.cm)].sort((a, b) => a - b); const q1 = s[Math.floor(s.length / 3)]; const q2 = s[Math.floor((2 * s.length) / 3)];
      const gt = (z) => (z.cm >= q2 ? "a" : z.cm < q1 ? "b" : null); const gp = (z) => (z.phase === "rising" ? "a" : z.phase === "falling" ? "b" : null);
      const r = (key, g) => f(stratDiff(vr, sk, g, (x) => x[key] - x[`e_${key}`]));
      console.log(`${v} lag${lag} win${win} | 1C 高−低 ${r("c1win", gt)} 上−下 ${r("c1win", gp)} | まくり 高−低 ${r("makuri", gt)} 上−下 ${r("makuri", gp)}`);
    }
  }
}
