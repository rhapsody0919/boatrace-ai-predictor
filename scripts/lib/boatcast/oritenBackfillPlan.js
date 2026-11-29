/**
 * オリジナル展示（bc_oriten）の過去分の取り込み（段1）の判断を決める純関数（DB・取得先に接続しない）。
 * 設計: docs/design/past-data-backfill/oriten-backfill.md §4・§5。ADR-0101 の追記 2026-11-27・2026-11-29。
 * ジョブ（取得・書き込み・台帳・自分を off にする）は oritenBackfillJob.js が、この判断だけを使う。
 */
import { MEASURE_STATUS, ORITEN_STATUSES } from "./oritenParser.js";
import { ORITEN_LABELS } from "./publicMap.js";

export const ORITEN_BACKFILL_SOURCE = "boatcast_oriten";

/** 値は全て目安（根拠なし）。最古の日だけは official-data-spec の実リクエスト（2026-11-29） */
export const ORITEN_BACKFILL_POLICY = Object.freeze({
  // JST の分（0 時からの分）。23:00 から翌 05:30 まで。定時の最後の取得（22:45 ごろ）と 06:30 のモーター使用開始日を避ける
  windowStartMin: 23 * 60,
  windowEndMin: 5 * 60 + 30,
  nightlyCap: 1000,
  perRunLimit: 60,
  canaryEvery: 50,
  maxAttempts: 3,
  emptyDayMinTargets: 24,
  emptyDaysToStop: 2,
  errorStreakToStop: 3,
  oldestDate: "2024-03-11",
  oldestProbeRaceId: "2024-03-11-24-01",
  canaryOritenRaceId: "2025-06-14-12-01",
});

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 今が取り込みの窓の中か、と今夜の始まり（JST 23:00 の瞬間、ISO）。窓の外なら nightStart は null。
 * @param {Date} now
 */
export function nightWindow(now, policy = ORITEN_BACKFILL_POLICY) {
  const jst = new Date(now.getTime() + JST_OFFSET_MS);
  const minutes = jst.getUTCHours() * 60 + jst.getUTCMinutes();
  const lateNight = minutes >= policy.windowStartMin;
  const earlyMorning = minutes < policy.windowEndMin;
  if (!lateNight && !earlyMorning) return { inWindow: false, nightStart: null, nightId: null };
  const jstMidnightMs = Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate());
  const startJstMs = jstMidnightMs + policy.windowStartMin * 60000 - (lateNight ? 0 : DAY_MS);
  const nightStart = new Date(startJstMs - JST_OFFSET_MS);
  return {
    inWindow: true,
    nightStart: nightStart.toISOString(),
    nightId: new Date(startJstMs).toISOString().slice(0, 10),
  };
}

/** 今夜にあと何件取れるか（今夜の試行の数が読めないときは呼び出し側が取らない）。1起動の上限も掛ける */
export function remainingBudget(triedTonight, policy = ORITEN_BACKFILL_POLICY) {
  if (!Number.isInteger(triedTonight) || triedTonight < 0) {
    throw new Error(`今夜の試行の数が整数ではありません: ${String(triedTonight)}`);
  }
  return Math.max(0, Math.min(policy.perRunLimit, policy.nightlyCap - triedTonight));
}

/**
 * 1つのレースの応答をどう扱うか（設計 §4 の表）。
 *   done       書いて済みにする
 *   retry      書かず、台帳を retry（attempts が上限で failed）
 *   stop_run   台帳を retry にし、この起動を止める（形の違う本文）
 *   stop_night 台帳を変えず、今夜を止める（429・503・ブレーカー）
 *   error      台帳を変えず、この起動を止める（5xx・時間切れ。続けば off）
 * @param {{status?: number|null, parsedStatus?: string|null, breakerOpen?: boolean, timedOut?: boolean}} res
 */
export function classifyResponse({ status = null, parsedStatus = null, breakerOpen = false, timedOut = false }) {
  if (breakerOpen || status === 429 || status === 503) return "stop_night";
  if (timedOut || status === null) return "error";
  if (status === 403) return "retry";
  if (status !== 200) return "error";
  if (parsedStatus === ORITEN_STATUSES.measured || parsedStatus === ORITEN_STATUSES.unmeasurable) return "done";
  return "stop_run";
}

/**
 * 台帳（backfill_progress）の1行。全ての行が同じ列を持つ（キーのそろった upsert）。
 * @param {{unit_id: string, attempts?: number}|null} prev 今の行（無ければ null）
 * @param {{raceId: string, decision: "done"|"retry"|"stop_run", httpStatus: number|null, error?: string|null, nowIso: string}} p
 */
export function nextProgressRow(prev, { raceId, decision, httpStatus, error = null, nowIso }, policy = ORITEN_BACKFILL_POLICY) {
  if (!["done", "retry", "stop_run"].includes(decision)) {
    throw new Error(`台帳に書かない判断です: ${decision}`);
  }
  const attempts = (prev?.attempts ?? 0) + 1;
  const status = decision === "done" ? "done" : attempts >= policy.maxAttempts ? "failed" : "retry";
  return {
    source: ORITEN_BACKFILL_SOURCE,
    unit_id: raceId,
    target_date: raceId.slice(0, 10),
    status,
    attempts,
    http_status: httpStatus,
    last_error: decision === "done" ? null : (error ?? `HTTP ${httpStatus}`),
    last_attempt_at: nowIso,
    updated_at: nowIso,
  };
}

const LAP_LABELS = new Set([ORITEN_LABELS.lap, ORITEN_LABELS.halfLap]);
const valueOf = (labels, values, match) => {
  const i = labels.findIndex(match);
  return i < 0 ? null : (values[i] ?? null);
};

/**
 * kb の期間（〜2025-12-02）の kb_archive_extra の行。レースの行（boat 0）と艇の行（1〜6）は列の集合が違うので
 * 別々に返す（呼び出し側は別の upsert で書く）。一周と桐生の半周ラップは oriten_lap に入れ、どちらかは item_labels で分かる。
 * @param {ReturnType<import("./oritenParser.js").parseOritenText>} parsed
 * @param {{raceId: string, fetchedAt: string, kbLastDate: string}} p
 */
export function buildKbExtraRows(parsed, { raceId, fetchedAt, kbLastDate }) {
  const raceDate = String(raceId).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}$/.test(String(raceId))) throw new Error(`race_id の形式が不正です: ${raceId}`);
  if (raceDate > kbLastDate) throw new Error(`kb の期間の外です（${raceId}、kb は ${kbLastDate} まで）`);
  const measured = parsed.status === ORITEN_STATUSES.measured;
  if (!measured && parsed.status !== ORITEN_STATUSES.unmeasurable) {
    throw new Error(`書けない解析の結果です: ${parsed.status}`);
  }
  const base = { race_id: raceId, source: ORITEN_BACKFILL_SOURCE, race_date: raceDate, fetched_at: fetchedAt };
  const race = {
    ...base,
    boat_number: 0,
    item_labels: [...parsed.labels],
    measure_status: measured ? MEASURE_STATUS.measured : MEASURE_STATUS.unmeasurable,
  };
  const labels = parsed.labels;
  const boats = measured
    ? parsed.rows.map((row) => ({
        ...base,
        boat_number: row.boatNumber,
        oriten_lap: valueOf(labels, row.values, (l) => LAP_LABELS.has(l)),
        oriten_turn: valueOf(labels, row.values, (l) => l === ORITEN_LABELS.turn),
        oriten_straight: valueOf(labels, row.values, (l) => l === ORITEN_LABELS.straight),
      }))
    : [];
  return { race, boats };
}

/**
 * 1日の取り込みを終えたときの「まるごと空」の数え（設計 §5）。対象が少ない日は数えない（変えない）。
 * @returns {{emptyDays: number, stop: boolean}}
 */
export function closeDay(emptyDays, { targets, ok }, policy = ORITEN_BACKFILL_POLICY) {
  let next = emptyDays;
  if (ok > 0) next = 0;
  else if (targets >= policy.emptyDayMinTargets) next = emptyDays + 1;
  return { emptyDays: next, stop: next >= policy.emptyDaysToStop };
}

/** 5xx・時間切れの続いた起動の数（成功した起動で0に戻す）と、off にするか */
export function nextErrorStreak(streak, hadError, policy = ORITEN_BACKFILL_POLICY) {
  const next = hadError ? streak + 1 : 0;
  return { errorStreak: next, stop: next >= policy.errorStreakToStop };
}
