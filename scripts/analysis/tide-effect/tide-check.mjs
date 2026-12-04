// 潮位（気象庁の推算）が会場の1コースの1着率・まくりの割合に効くかの手元の検証（data-gaps plan.md §3.3、J2）。DB に繋がない
// 素の差と「レース番号×四半期」の層の差を出す最初の台本。判定は tide-check-review.mjs（data-scientist の審査、2026-12-04）
// 使い方: node scripts/analysis/tide-effect/tide-check.mjs <K・B の写し parsed/> <潮位表の txt のフォルダ（{年}/{地点}.txt）> <出力.json>
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { pathToFileURL } from "node:url";

/** 会場 → 推算の地点（plan.md §5）。sub は代用の地点 */
export const VENUE_STATION = {
  3: { st: "TK" }, 4: { st: "TK" }, 6: { st: "MI" }, 14: { st: "KM", sub: true }, 15: { st: "TX" }, 16: { st: "J8" },
  17: { st: "Q8" }, 18: { st: "QA" }, 19: { st: "CF" }, 20: { st: "N0", sub: true }, 22: { st: "QF" }, 24: { st: "NS", sub: true },
};
export const FROM = "2020-02-01";
export const TO = "2025-12-03"; // kb の期間の終わり（含まない）
export const SPLIT = "2023-01-01"; // 前後の期間の境
export const EXTREME_MIN = 30; // 満潮・干潮の前後この分は high・low（目安、根拠なし）
export const MIN_DIFF = 0.02;

/** 潮位表の1行（readme: 1〜72桁 毎時、73〜78 年月日、79〜80 地点、81〜108 満潮 時刻4桁＋潮位3桁×4、109〜136 干潮） */
export function parseTideLine(line) {
  const hourly = Array.from({ length: 24 }, (_, h) => Number(line.slice(h * 3, h * 3 + 3)));
  const ymd = line.slice(72, 78).replace(/ /g, "0");
  const date = `20${ymd.slice(0, 2)}-${ymd.slice(2, 4)}-${ymd.slice(4, 6)}`;
  const ext = (from) => Array.from({ length: 4 }, (_, i) => line.slice(from + i * 7, from + i * 7 + 4))
    .filter((t) => t.trim() !== "9999" && t.trim() !== "")
    .map((t) => Number(t.slice(0, 2).trim()) * 60 + Number(t.slice(2, 4)));
  return { date, station: line.slice(78, 80), hourly, highs: ext(80), lows: ext(108) };
}

/** 締切の分（0〜1439）での潮位（毎時の値を直線で補う）と位相 */
export function tideAt(day, next, minute) {
  const h = Math.floor(minute / 60);
  const a = day.hourly[h];
  const b = h < 23 ? day.hourly[h + 1] : next?.hourly[0];
  if (b == null || Number.isNaN(a) || Number.isNaN(b)) return null;
  const cm = a + ((b - a) * (minute - h * 60)) / 60;
  const near = (ts) => ts.some((t) => Math.abs(t - minute) <= EXTREME_MIN);
  let phase;
  if (near(day.highs)) phase = "high";
  else if (near(day.lows)) phase = "low";
  else phase = b > a ? "rising" : "falling";
  return { cm, phase };
}

const toMin = (hhmm) => { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + m; };

function loadTides(dir) {
  const map = new Map(); // `${st}|${date}` → day
  for (const y of fs.readdirSync(dir)) {
    for (const f of fs.readdirSync(path.join(dir, y))) {
      for (const line of fs.readFileSync(path.join(dir, y, f), "utf8").split(/\r?\n/)) {
        if (line.length < 136) continue;
        const d = parseTideLine(line);
        map.set(`${d.station}|${d.date}`, d);
      }
    }
  }
  return map;
}

const nextDate = (d) => new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);

/** 写しの日の json を、期間 [FROM, TO) の分だけ順に読む（tide-check-review.mjs も使う） */
export function* readDays(archive) {
  for (const m of fs.readdirSync(archive).sort()) {
    const dir = path.join(archive, m);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir).sort().filter((x) => x.endsWith(".json.gz"))) {
      const day = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, f))));
      if (day.date >= FROM && day.date < TO) yield day;
    }
  }
}

/** 1日の、干満差のある会場のレース（1着と1コースの艇があるものだけ） */
function racesOfDay(day) {
  const deadlines = new Map();
  for (const v of day.b?.venues ?? []) for (const r of v.races ?? []) deadlines.set(`${v.venue_code}|${r.race_number}`, r.deadline_time);
  const out = [];
  for (const v of (day.k?.venues ?? []).filter((x) => VENUE_STATION[x.venue_code])) {
    for (const r of v.races ?? []) {
      const winner = (r.rows ?? []).find((x) => x.rank === 1);
      const c1 = (r.rows ?? []).find((x) => x.course === 1);
      if (!winner || !c1) continue;
      out.push({ date: day.date, v: v.venue_code, rn: r.race_number, deadline: deadlines.get(`${v.venue_code}|${r.race_number}`), c1win: c1.rank === 1 ? 1 : 0, makuri: r.technique === "まくり" ? 1 : 0 });
    }
  }
  return out;
}

function* races(archive) {
  for (const day of readDays(archive)) yield* racesOfDay(day);
}

export function run(archive, tideDir) {
  const tides = loadTides(tideDir);
  const rows = [];
  let noDeadline = 0; let noTide = 0;
  for (const r of races(archive)) {
    if (!r.deadline) { noDeadline += 1; continue; }
    const st = VENUE_STATION[r.v].st;
    const day = tides.get(`${st}|${r.date}`);
    const t = day && tideAt(day, tides.get(`${st}|${nextDate(r.date)}`), toMin(r.deadline));
    if (!t) { noTide += 1; continue; }
    rows.push({ ...r, ...t, half: r.date < SPLIT ? "前" : "後" });
  }
  const venues = {};
  for (const v of Object.keys(VENUE_STATION).map(Number)) {
    const vr = rows.filter((r) => r.v === v);
    if (vr.length === 0) { venues[v] = { n: 0 }; continue; }
    const cms = vr.map((r) => r.cm).sort((a, b) => a - b);
    const [q1, q2] = [cms[Math.floor(cms.length / 3)], cms[Math.floor((2 * cms.length) / 3)]];
    const tert = (cm) => (cm < q1 ? "低" : cm < q2 ? "中" : "高");
    const cell = (xs, key) => ({ n: xs.length, rate: xs.length ? xs.reduce((s, x) => s + x[key], 0) / xs.length : null });
    // 層（レースの番号 × 四半期）の中で比べた差の重みつき平均。大潮の満潮・干潮はその土地でほぼ決まった時刻に来るので、
    // 潮位と時刻（番組の組み方）が重なる。重みは n_a·n_b/(n_a+n_b)
    const stratDiff = (xs, inA, inB, key) => {
      const strata = new Map();
      for (const x of xs) {
        const k = `${x.rn}|${Math.floor((Number(x.date.slice(5, 7)) - 1) / 3)}`;
        if (!strata.has(k)) strata.set(k, []);
        strata.get(k).push(x);
      }
      let sw = 0; let sd = 0; let sv = 0;
      for (const g of strata.values()) {
        const a = g.filter(inA); const b = g.filter(inB);
        if (a.length < 5 || b.length < 5) continue;
        const ra = a.reduce((s, x) => s + x[key], 0) / a.length; const rb = b.reduce((s, x) => s + x[key], 0) / b.length;
        const w = (a.length * b.length) / (a.length + b.length);
        sw += w; sd += w * (ra - rb); sv += w * w * ((ra * (1 - ra)) / a.length + (rb * (1 - rb)) / b.length);
      }
      return sw ? { d: sd / sw, se: Math.sqrt(sv) / sw } : null;
    };
    const diff = (a, b) => (a.n && b.n ? { d: a.rate - b.rate, se: Math.sqrt((a.rate * (1 - a.rate)) / a.n + (b.rate * (1 - b.rate)) / b.n) } : null);
    const out = { station: VENUE_STATION[v].st, substitute: !!VENUE_STATION[v].sub, n: vr.length, cutoffs_cm: [q1, q2] };
    for (const key of ["c1win", "makuri"]) {
      const res = {};
      for (const half of ["前", "後"]) {
        const h = vr.filter((r) => r.half === half);
        const hi = cell(h.filter((r) => tert(r.cm) === "高"), key); const lo = cell(h.filter((r) => tert(r.cm) === "低"), key);
        const ri = cell(h.filter((r) => r.phase === "rising"), key); const fa = cell(h.filter((r) => r.phase === "falling"), key);
        res[half] = {
          high: hi, low: lo, rising: ri, falling: fa, high_minus_low: diff(hi, lo), rising_minus_falling: diff(ri, fa),
          high_minus_low_strat: stratDiff(h, (r) => tert(r.cm) === "高", (r) => tert(r.cm) === "低", key),
          rising_minus_falling_strat: stratDiff(h, (r) => r.phase === "rising", (r) => r.phase === "falling", key),
        };
      }
      const pass = (k) => {
        const a = res["前"][k]; const b = res["後"][k];
        return !!(a && b && Math.sign(a.d) === Math.sign(b.d) && Math.abs(a.d) >= MIN_DIFF && Math.abs(b.d) >= MIN_DIFF);
      };
      res.pass = { tertile: pass("high_minus_low"), phase: pass("rising_minus_falling"), tertile_strat: pass("high_minus_low_strat"), phase_strat: pass("rising_minus_falling_strat") };
      out[key] = res;
    }
    venues[v] = out;
  }
  return { from: FROM, to: TO, split: SPLIT, extreme_min: EXTREME_MIN, min_diff: MIN_DIFF, races: rows.length, no_deadline: noDeadline, no_tide: noTide, venues };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) { // 空白を含むパスでも動く比べ方
  const [archive, tideDir, out] = process.argv.slice(2);
  const res = run(archive, tideDir);
  fs.writeFileSync(out, `${JSON.stringify(res, null, 1)}\n`);
  console.log(`レース ${res.races}・締切なし ${res.no_deadline}・潮位なし ${res.no_tide}`);
  for (const [v, x] of Object.entries(res.venues)) {
    if (!x.n) { console.log(v, "なし"); continue; }
    const f = (k, m) => ["前", "後"].map((h) => (x[k][h][m] ? (x[k][h][m].d * 100).toFixed(1) : "-")).join("/");
    const g = (k, m) => ["前", "後"].map((h) => (x[k][h][m] ? `${(x[k][h][m].d * 100).toFixed(1)}±${(x[k][h][m].se * 196).toFixed(1)}` : "-")).join(" / ");
    const ok = (o) => Object.entries(o).filter(([, b]) => b).map(([k]) => k).join(",") || "-";
    console.log(`${v}${x.substitute ? "（代用）" : ""} n=${x.n}\n  1C 高−低 素 ${f("c1win", "high_minus_low")} 層 ${g("c1win", "high_minus_low_strat")} ／ 上げ−下げ 素 ${f("c1win", "rising_minus_falling")} 層 ${g("c1win", "rising_minus_falling_strat")} 通過 ${ok(x.c1win.pass)}\n  まくり 高−低 層 ${g("makuri", "high_minus_low_strat")} ／ 上げ−下げ 層 ${g("makuri", "rising_minus_falling_strat")} 通過 ${ok(x.makuri.pass)}`);
  }
}
