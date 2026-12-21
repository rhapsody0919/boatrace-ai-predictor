/**
 * 結果のページ（raceresult）の気象の取り直し（段2a、本体の期の欠け）の判断を決める純関数（DB・取得先に接続しない）。
 * 設計: docs/design/past-data-backfill/weather-racelist-backfill.md §1〜§6。ADR-0101 の追記 2026-12-09。
 * 書く先は data-gaps の M4 `race_result_weather`（docs/design/data-gaps/db-draft.md §3）。段・今夜の残り・失敗の続きは段1の関数に policy を渡して使う。
 */
import * as cheerio from "cheerio";
import { convertWindDirection, hasAnyWeather, scrapeConditions } from "../beforeinfoWeather.js";
import { compareCell, isProfileMorning, pickSpread, v0Verdicts } from "../beforeinfoBackfill/plan.js";
import { sameDayWindow } from "../racelistBackfill/plan.js";

export const RACERESULT_BACKFILL_SOURCE = "raceresult";
export const RACERESULT_BLOCK_PATH = "/owpc/pc/race/raceresult";

/** 値は全て目安（根拠なし）。段1（ORITEN_BACKFILL_POLICY）と同じ名で持ち、段1の関数がそのまま読める */
export const RACERESULT_BACKFILL_POLICY = Object.freeze({
  // JST 03:00〜04:50（オーナー 2026-12-09「推奨通りでよい」）。本番の結果の取得（07:00〜00:59）と重ねず、03:00 までは段4、
  // 05:00 の races_init・05:30 の motor_pretest の前に終える。racer_profiles の朝（毎月2日ほか 03:00〜05:50）は取らない
  windowStartMin: 3 * 60,
  windowEndMin: 4 * 60 + 50,
  // 窓で取れるのは 22起動×120≒2,640。最初の夜だけ 1,000
  nightlyCaps: [1000, null],
  intervalsMs: [2000, 2000],
  cleanNightsToStepUp: 2,
  perRunLimit: 120,
  runDeadlineSec: 240,
  maxAttempts: 3,
  errorStreakToStop: 3,
  // 本体の期で、結果のページの値が入る前（2026-09-19 から race_conditions が結果のページの値を持つ。data-gaps §3.4）。新しい日から
  firstDate: "2025-12-03",
  lastDate: "2026-09-18",
});

/** 窓（racer_profiles の朝は取らない） */
export function windowOf(now, policy = RACERESULT_BACKFILL_POLICY) {
  return isProfileMorning(now) ? { inWindow: false, nightStart: null, nightId: null } : sameDayWindow(now, policy);
}

export const intervalOf = (ramp, policy = RACERESULT_BACKFILL_POLICY) => policy.intervalsMs[ramp?.stage ?? 0] ?? policy.intervalsMs[0];

/** race_id（YYYY-MM-DD-JJ-RR）の raceresult の URL */
export function raceresultUrl(raceId) {
  const m = /^(\d{4})-(\d{2})-(\d{2})-(\d{2})-(\d{2})$/.exec(String(raceId));
  if (!m) throw new Error(`race_id の形式が不正です: ${raceId}`);
  const [, y, mo, d, jcd, rr] = m;
  return `https://www.boatrace.jp/owpc/pc/race/raceresult?rno=${Number(rr)}&jcd=${jcd}&hd=${y}${mo}${d}`;
}

/** ページの気象（scrapeConditions の形） */
export const parseWeather = (html) => scrapeConditions(cheerio.load(html));

/**
 * 1つのレースの応答をどう扱うか（設計 §6）。off（403・パスのブレーカー）・stop_night（429・503・ホストのブレーカー）・
 * error（5xx・時間切れ）・done（気象が1項目でも読めた）・retry（読めない）
 */
export function classifyResponse({ status = null, breakerKey = null, timedOut = false, conditions = null }) {
  if (breakerKey) return breakerKey.endsWith(RACERESULT_BLOCK_PATH) ? "off" : "stop_night";
  if (status === 403) return "off";
  if (status === 429 || status === 503) return "stop_night";
  if (timedOut || status !== 200) return "error";
  return hasAnyWeather(conditions) ? "done" : "retry";
}

/** 本体の行が欠けているか（行が無い・風向が無く風速が0でない・気温が無い） */
export function needsWeather(row) {
  if (!row) return true;
  const calm = row.wind_speed != null && Number(row.wind_speed) === 0;
  return (row.wind_direction == null && !calm) || row.temperature == null;
}

/** race_result_weather の1行（列は全部の行で同じ。風向は矢印の番号の名で race_conditions と同じ語彙。17=無風は NULL） */
export function buildWeatherRow(raceId, c, fetchedAt, policy = RACERESULT_BACKFILL_POLICY) {
  raceresultUrl(raceId);
  const raceDate = raceId.slice(0, 10);
  if (raceDate < policy.firstDate || raceDate > policy.lastDate) throw new Error(`段2a の範囲の外です（${raceId}）`);
  if (!hasAnyWeather(c)) throw new Error(`気象を読めていません（${raceId}）`);
  return {
    race_id: raceId, race_date: raceDate, weather: c.weather, wind_direction: convertWindDirection(c.windDirection),
    wind_speed: c.windVelocity, wave_height: c.waveHeight, temperature: c.airTemp, water_temperature: c.waterTemp, fetched_at: fetchedAt,
  };
}

/** 台帳（backfill_progress）の1行。全ての行が同じ列を持つ */
export function nextProgressRow(prev, { raceId, decision, httpStatus, error = null, nowIso }, policy = RACERESULT_BACKFILL_POLICY) {
  if (!["done", "retry"].includes(decision)) throw new Error(`台帳に書かない判断です: ${decision}`);
  const attempts = (prev?.attempts ?? 0) + 1;
  const status = decision === "done" ? "done" : attempts >= policy.maxAttempts ? "failed" : "retry";
  return {
    source: RACERESULT_BACKFILL_SOURCE, unit_id: raceId, target_date: raceId.slice(0, 10), status, attempts,
    http_status: httpStatus, last_error: decision === "done" ? null : (error ?? `HTTP ${httpStatus}`),
    last_attempt_at: nowIso, updated_at: nowIso,
  };
}

/** V0（設計 §5 (a)）: 2026-10〜11 の結果のページから書いた本体の行を1日5レース取り直す。線は段3と同じ（300・99%、目安（根拠なし）。数はレース） */
export const V0_POLICY = Object.freeze({
  from: "2026-10-01",
  to: "2026-11-30",
  perDay: 5,
  minBoats: 300,
  passRate: 0.99,
  maxMismatches: 20,
  perRunLimit: 60,
  nightlyCap: 1000,
});

export const V0_COLUMNS = Object.freeze(
  ["weather", "wind_direction", "wind_speed", "wave_height", "temperature", "water_temperature"].map((col) => ({ col, now: (r) => r[col] })),
);

const tally = (c, kind) => {
  const t = { match: 0, mismatch: 0, filled: 0, lost: 0, bothNull: 0, skip: 0, ...(c ?? {}) };
  return { ...t, [kind]: t[kind] + 1 };
};

const addDay = (d) => new Date(Date.parse(`${d}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

export function v0Days(p = V0_POLICY) {
  const out = [];
  for (let d = p.from; d <= p.to; d = addDay(d)) out.push({ date: d, k: p.perDay });
  return out;
}

export { pickSpread };

/** 取り直したページの気象を本体の列の名と形にする（風向は名。読めていなければ null） */
const weatherNow = (c) => (hasAnyWeather(c)
  ? { weather: c.weather, wind_direction: convertWindDirection(c.windDirection), wind_speed: c.windVelocity, wave_height: c.waveHeight, temperature: c.airTemp, water_temperature: c.waterTemp }
  : null);

/** 1レースを数えに足す（本体の race_conditions の行と、取り直したページの値。風向は名で比べる） */
export function tallyV0(acc, raceId, stored, conditions, p = V0_POLICY) {
  const now = weatherNow(conditions);
  const cols = { ...(acc.cols ?? {}) };
  const mismatches = [...(acc.mismatches ?? [])];
  for (const spec of V0_COLUMNS) {
    const kind = compareCell(spec, stored ?? {}, now);
    cols[spec.col] = tally(cols[spec.col], kind);
    if ((kind === "mismatch" || kind === "lost") && mismatches.length < p.maxMismatches) {
      mismatches.push({ col: spec.col, raceId, stored: stored?.[spec.col] ?? null, now: now?.[spec.col] ?? null });
    }
  }
  return { races: (acc.races ?? 0) + 1, cols, mismatches };
}

export const v0WeatherVerdicts = (cols, p = V0_POLICY) => v0Verdicts(cols, p);
