/**
 * 会場ページ「潮と成績」の見せる値（docs/design/data-gaps/analysis/tide-display.md）。
 * 表は public/data/tide-venue-stats.json（scripts/analysis/tide-effect/tide-venue-stats.mjs が作る）から、
 * 「今日の潮」は tide_station_daily の今日と翌日の行（fromStationDailyRow の形）と、その日の締切の時刻から作る。
 * 太字（bold）は台本が JSON に書いた判定をそのまま使い、ここで決め直さない。文言は i18n、ここは値と時刻だけ
 */
import { tideAtMinute } from "./tide.js";

/** 画面の並び（まくり → 1コースの1着率、3版のモックの順） */
export const TIDE_METRICS = Object.freeze(["makuri", "c1win"]);
const PHASES = ["rising", "falling"];
const MINUS = "−";

/** ポイントの差を符号つきで（+1.5・−2.3・±0.0）。値が無ければ空 */
export const signedPt = (v) => (v == null ? "" : `${v > 0 ? "+" : v < 0 ? MINUS : "±"}${Math.abs(v).toFixed(1)}`);

const dayBefore = (ymd) => new Date(Date.parse(`${ymd}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

function metricOf(venue, key) {
  const m = venue.metrics?.[key];
  if (!m || PHASES.some((p) => !m.rows?.[p])) throw new Error(`潮と成績の JSON に ${key} の行が無い（台本の出力の形が変わった）`);
  return m;
}

/**
 * 会場の表の値。干満差の無い会場・JSON に無い会場は null（画面は出さない）
 * @param {{ period: { from: string, toExclusive: string }, venues: Record<string, unknown> }|null|undefined} stats
 * @param {number|string} venueCode
 */
export function tideVenueView(stats, venueCode) {
  const venue = stats?.venues?.[String(Number(venueCode))];
  if (!venue) return null;
  const metrics = TIDE_METRICS.map((key) => {
    const m = metricOf(venue, key);
    return { key, n: m.n, rate: m.rate, rows: PHASES.map((phase) => ({ phase, ...m.rows[phase] })) };
  });
  const pair = (key, field) => PHASES.map((p) => signedPt(metricOf(venue, key).rows[p][field])).join("／");
  return {
    station: venue.station,
    period: { from: stats.period.from.slice(0, 7), to: dayBefore(stats.period.toExclusive) },
    metrics,
    note: { c1Raw: pair("c1win", "diff"), c1Adj: pair("c1win", "adjDiff"), c1Late: pair("c1win", "lateDiff"), mkAdj: pair("makuri", "adjDiff"), mkLate: pair("makuri", "lateDiff") },
    aucMeasured: venue.aucMeasured === true,
  };
}

/** 棒の目盛りの右端（%）。指標の行の最大の率の1.25倍を10の単位に切り上げ（差が棒で見える幅。モックの 40・60 に近い） */
export function barScaleMax(metric) {
  const top = Math.max(metric.rate, ...metric.rows.map((r) => r.rate));
  return Math.min(100, Math.max(10, Math.ceil((top * 1.25) / 10) * 10));
}

const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** "HH:MM"・"HH:MM:SS" → 分。読めなければ null */
export function minuteOfClock(t) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t ?? ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** 締切の範囲で、位相が phase の続く時間帯（[始め, 終わり] の分） */
function phaseWindows(day, nextDay, from, to, phase) {
  const out = [];
  let start = null;
  for (let m = from; m <= to; m += 1) {
    const hit = tideAtMinute(day, nextDay, m)?.phase === phase;
    if (hit && start == null) start = m;
    if (!hit && start != null) { out.push([start, m - 1]); start = null; }
  }
  if (start != null) out.push([start, to]);
  return out;
}

/**
 * 今日の潮: 締切の最初から最後までに入る満潮・干潮と、締切が上げ潮・下げ潮になる時間帯（満潮・干潮の前後30分は除く）。
 * windows は上げ潮と下げ潮を時刻の順に並べた物（上げ潮だけを出すと狙い目の推奨に読めるので両方、取りまとめ 12/4）。
 * risingWindows は前の形（画面が windows に移ったら消す）。潮位の行か締切が無ければ null
 * @param {{ hourly: number[], highs: {minute: number}[], lows: {minute: number}[] }|null} day
 * @param {{ hourly: number[] }|null} nextDay
 * @param {Iterable<string|null|undefined>} startClocks その日の締切の時刻
 */
export function todayTide(day, nextDay, startClocks) {
  const minutes = [...(startClocks ?? [])].map(minuteOfClock).filter((m) => m != null);
  if (!day || minutes.length === 0) return null;
  const from = Math.min(...minutes);
  const to = Math.max(...minutes);
  const events = [...day.highs.map((x) => ({ kind: "high", minute: x.minute })), ...day.lows.map((x) => ({ kind: "low", minute: x.minute }))]
    .filter((e) => e.minute >= from && e.minute <= to)
    .sort((a, b) => a.minute - b.minute)
    .map((e) => ({ kind: e.kind, clock: clock(e.minute) }));
  const span = (phase) => phaseWindows(day, nextDay, from, to, phase).map(([a, b]) => ({ phase, start: a, from: clock(a), to: clock(b) }));
  const rising = span("rising");
  const windows = [...rising, ...span("falling")].sort((a, b) => a.start - b.start).map(({ phase, from: f, to: t }) => ({ phase, from: f, to: t }));
  return { events, windows, risingWindows: rising.map(({ from: f, to: t }) => ({ from: f, to: t })) };
}
