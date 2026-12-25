/**
 * 締切前の再予想（5・6号艇アラート、ADR-0117）の判定と書く行（純粋関数）。読み書きと木の評価は呼び手。
 *   - previousRaceWeather: R−1 の気象の出所（ADR「気象の取り方」の1〜2。無ければ null＝まだ無い）
 *   - liveDecision: 書く・待つ・書かない（ADR「書かない条件」）
 *   - windowReason・exhibitionReady: liveDecision と読み手（材料を読むレースの絞り込み）が共有する窓と展示の条件
 *   - liveRow: outer_alert_live の1行（docs/design/outer-boats-alert/live-db-draft.md の列）
 * 時刻は races.start_time（締切予定、JST）を基準にする（raceFactsMain.js の conditionSourceOf と同じ）。
 */
import { LATE_COLS, MORNING_COLS } from "./outerAlertLiveFeatures.js";
import { windSectorOf } from "./windSector.js";

/** 締切の何分前まで書くか・気象を何分前まで待つか（ADR-0117。幅は目安、根拠なし。待ちは analogyV16Exhibition.js の前例） */
export const LIVE_TIMING = Object.freeze({ cutoffMinutes: 2, weatherWaitMinutes: 4 });
const MIN = 60 * 1000;
const BOATS = [0, 1, 2, 3, 4, 5];

/** races.start_time（"HH:MM:SS"）を JST の時刻（ms）にする。無ければ NaN */
export const deadlineMs = (raceDate, startTime) => (raceDate && startTime ? Date.parse(`${raceDate}T${startTime}+09:00`) : NaN);

const hasWeather = (c) => c != null && [c.wind_speed, c.wave_height].some((v) => v != null);
const weatherOf = (c, venueCode) => ({
  windSpeed: c.wind_speed ?? null,
  waveHeight: c.wave_height ?? null,
  windSector: windSectorOf({ era: "main", venueCode, direction: c.wind_direction ?? null, speed: c.wind_speed ?? null, hasCondition: true }),
});

/**
 * R−1 の気象。
 * @param {{ raceDate: string, venueCode: number, prevStartTime: string|null, prevConditions: object|null, currentConditions: object|null }} input
 *   prevStartTime は同じ日・同じ場の race_number−1 の races.start_time（R−1 が無ければ null）。conditions は race_conditions の行
 * @returns {{ src: "prev_result"|"beforeinfo_prev"|"missing", weather: object|null, observedAt: string|null }|null}
 *   R−1 が無い（1R 等）なら missing。R−1 の値がまだ無ければ null（待つか、待ちの期限の後に missing にするのは liveDecision）
 */
export function previousRaceWeather({ raceDate, venueCode, prevStartTime, prevConditions, currentConditions }) {
  const prevStart = deadlineMs(raceDate, prevStartTime);
  if (Number.isNaN(prevStart)) return { src: "missing", weather: null, observedAt: null };
  const observed = (c) => (c?.weather_observed_at ? Date.parse(c.weather_observed_at) : NaN);
  if (hasWeather(prevConditions) && observed(prevConditions) >= prevStart)
    return { src: "prev_result", weather: weatherOf(prevConditions, venueCode), observedAt: prevConditions.weather_observed_at };
  if (hasWeather(currentConditions) && observed(currentConditions) === prevStart)
    return { src: "beforeinfo_prev", weather: weatherOf(currentConditions, venueCode), observedAt: currentConditions.weather_observed_at };
  return null;
}

const MISSING = Object.freeze({ src: "missing", weather: null, observedAt: null });

/** 展示と出走表を読まなくても書かないと分かる理由。窓の中でまだ書いていなければ null */
export function windowReason({ written, deadline, now }) {
  if (written) return "already_written";
  if (!Number.isFinite(deadline)) return "no_deadline";
  return now >= deadline - LIVE_TIMING.cutoffMinutes * MIN ? "window_missed" : null;
}

/** 6艇の展示タイムがそろったか */
export const exhibitionReady = (exTimes) => Array.isArray(exTimes) && exTimes.length === 6 && exTimes.every((t) => typeof t === "number" && !Number.isNaN(t));

/**
 * 書く・待つ・書かない。
 * @param {{ now: number, deadline: number, written: boolean, morning: { racer_ids: number[], x_morning: object|null }|null,
 *   racerIds: number[], absent: boolean, exTimes: (number|null)[], weather: ReturnType<typeof previousRaceWeather> }} s
 * @returns {{ act: "write"|"wait"|"skip", reason: string, weather?: object }}
 */
export function liveDecision(s) {
  const out = windowReason(s);
  if (out) return { act: "skip", reason: out };
  if (!s.morning) return { act: "skip", reason: "no_morning_row" };
  if (!s.morning.x_morning) return { act: "skip", reason: "no_x_morning" };
  if (s.absent) return { act: "skip", reason: "absent" };
  const same = Array.isArray(s.racerIds) && s.racerIds.length === 6 && s.racerIds.every((id, i) => id === s.morning.racer_ids[i]);
  if (!same) return { act: "skip", reason: "racer_changed" };
  if (!exhibitionReady(s.exTimes))
    return { act: "wait", reason: "exhibition" };
  if (s.weather) return { act: "write", reason: s.weather.src, weather: s.weather };
  if (s.now < s.deadline - LIVE_TIMING.weatherWaitMinutes * MIN) return { act: "wait", reason: "weather" };
  return { act: "write", reason: "weather_timeout", weather: MISSING };
}

/** x_morning（{cols, rows}、欠けは null）を 6艇 × 34列（欠けは NaN）にする。列が MORNING_COLS と違えば throw */
export function morningMatrix(xMorning) {
  const { cols, rows } = xMorning ?? {};
  if (!Array.isArray(cols) || cols.length !== MORNING_COLS.length || cols.some((c, i) => c !== MORNING_COLS[i]))
    throw new Error("x_morning の列が MORNING_COLS と違う（朝のモデルの版と締切前の木の版がずれている）");
  if (!Array.isArray(rows) || rows.length !== 6 || rows.some((r) => !Array.isArray(r) || r.length !== cols.length))
    throw new Error("x_morning が6艇 × 列の形でない");
  return rows.map((r) => r.map((v) => (v === null ? NaN : v)));
}

/** 120組の並び（[w,j,k] の辞書順。predict.py の PERMS と同じ） */
export const TRIFECTA_KEYS = Object.freeze(
  BOATS.flatMap((w) => BOATS.flatMap((j) => (j === w ? [] : BOATS.filter((k) => k !== w && k !== j).map((k) => `${w + 1}-${j + 1}-${k + 1}`)))),
);

/** 降順の並び（同じ値は艇番の小さい方が先。numpy の argsort(-x, kind="stable") と同じ） */
const desc = (vals, skip) => BOATS.filter((b) => !skip.includes(b)).sort((a, b) => vals[b] - vals[a] || a - b);

/** predict.py の cond_top と同じ形（新人を除く1着の上位3艇、条件つきの2着・3着の上位2艇）。候補が無ければ null */
export function condTop(p, q2, trifecta, rookie) {
  const q3 = (w, j, k) => (p[w] * q2[w][j] > 0 ? trifecta[`${w + 1}-${j + 1}-${k + 1}`] / (p[w] * q2[w][j]) : 0);
  const out = desc(p, BOATS.filter((b) => rookie[b])).slice(0, 3).map((w) => ({
    first: w + 1,
    next: desc(q2[w], [w]).slice(0, 2).map((j) => {
      const v = BOATS.map((k) => (k === w || k === j ? 0 : q3(w, j, k)));
      return { second: j + 1, p: q2[w][j], third: desc(v, [w, j]).slice(0, 2).map((k) => ({ boat: k + 1, p: v[k] })) };
    }),
  }));
  return out.length ? out : null;
}

const nullIfNaN = (v) => (Number.isNaN(v) ? null : v);

/**
 * outer_alert_live の1行。
 * @param {{ raceId: string, raceDate: string, racerIds: number[], result: { p: number[], q2: number[][], trifecta: Record<string, number> },
 *   rookie: boolean[], late: number[][], weather: object, morningModelVersion: string, liveModelVersion: string }} a
 *   late は lateColumns の 6艇 × 8（欠けは NaN）、rookie は朝の p_top3_rookie が null でない艇
 */
export function liveRow(a) {
  const tri = TRIFECTA_KEYS.map((k) => a.result.trifecta[k]);
  if (tri.some((v) => typeof v !== "number" || !Number.isFinite(v))) throw new Error(`${a.raceId}: 120組がそろっていない`);
  const within = (places) => BOATS.map((b) => TRIFECTA_KEYS.reduce((s, k, i) => (k.split("-").slice(0, places).includes(String(b + 1)) ? s + tri[i] : s), 0));
  return {
    race_id: a.raceId,
    race_date: a.raceDate,
    racer_ids: a.racerIds,
    p_win: a.result.p,
    p_top2: within(2),
    p_top3: within(3),
    p_trifecta: tri,
    cond_top: condTop(a.result.p, a.result.q2, a.result.trifecta, a.rookie),
    x_late: { cols: [...LATE_COLS], rows: a.late.map((r) => r.map(nullIfNaN)) },
    wx_src: a.weather.src,
    wx_observed_at: a.weather.observedAt,
    morning_model_version: a.morningModelVersion,
    live_model_version: a.liveModelVersion,
  };
}
