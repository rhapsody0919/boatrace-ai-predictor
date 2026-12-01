/**
 * オリジナル展示（bc_oriten）の過去分の取り込み（段1）の判断を決める純関数（DB・取得先に接続しない）。
 * 設計: docs/design/past-data-backfill/oriten-backfill.md §4・§5。ADR-0101 の追記 2026-11-27・2026-11-29。
 * ジョブ（取得・書き込み・台帳・自分を off にする）は oritenBackfillJob.js が、この判断だけを使う。
 */
import { MEASURE_STATUS, ORITEN_STATUSES } from "./oritenParser.js";
import { ORITEN_LABELS } from "./publicMap.js";
import { computeOritenHash } from "./oritenRows.js";

export const ORITEN_BACKFILL_SOURCE = "boatcast_oriten";

/** 値は全て目安（根拠なし）。最古の日だけは official-data-spec の実リクエスト（2026-11-29） */
export const ORITEN_BACKFILL_POLICY = Object.freeze({
  // JST の分（0 時からの分）。23:00 から翌 05:30 まで。定時の最後の取得（22:45 ごろ）と 06:30 のモーター使用開始日を避ける
  windowStartMin: 23 * 60,
  windowEndMin: 5 * 60 + 30,
  // 1夜の上限の段（件＝台帳の行。カナリアを含むリクエストは約5%多い）。null は「窓で取れるだけ」（1起動の上限×起動の回数、
  // cron 5分ごとで78回×100≒7,800）。止めも異常も無く上限まで取った夜が2夜続けば1段上げる（ADR-0101 の追記 2026-11-30）
  nightlyCaps: [1000, 3000, 6000, null],
  cleanNightsToStepUp: 2,
  perRunLimit: 100,
  // 1起動の始めからこの秒を過ぎたら新しい1件を始めない（maxDuration 300 − 60。最悪の1件は 15秒×3回と待ちで約50秒）
  runDeadlineSec: 240,
  canaryEvery: 50,
  maxAttempts: 3,
  emptyDayMinTargets: 24,
  emptyDaysToStop: 2,
  errorStreakToStop: 3,
  venueDayMinTargets: 6,
  venueEmptyDaysToPause: 3,
  oldestDate: "2024-03-11",
  oldestProbeRaceId: "2024-03-11-24-01",
  canaryOritenRaceId: "2025-06-14-12-01",
  // 会場が BOATCAST に出し始めた日（これより前は対象にしない）。津は 2025-10-02 以前が 403、10-04 以降が 200
  // （2026-12-01 に1Rを手で取り直した。V0 の kb の抜き取りで 2/22）。会場の休みは一度休むと戻らないので、
  // ここで外さないと 2024-03 で津を休ませ、2025-10-04 以降の津も取らない
  venuePublicFrom: Object.freeze({ "09": "2025-10-04" }),
});

/** その日に会場がファイルを出していたか（過去分だけの判断。純関数） */
export function venuePublishedOn(jo, date, policy = ORITEN_BACKFILL_POLICY) {
  const from = policy.venuePublicFrom[jo];
  return !from || date >= from;
}

/**
 * 本体に行のあるレースを取り直すとき、Last-Modified がレースの日の翌日 JST 00:00 以降か（書き直しの後の版か）。純関数。
 * 公式は翌日 JST 00:0x に前日のファイルを書き直す（2026-12-01 に手で取った Last-Modified で 00:02〜00:14）。「前日」は JST 0:00 に
 * 切り替わるので、0時台の起動は書き直しの前の版を取りうる。それを done にすると台帳で二度と取らない（審査 2026-12-01 の P1）。
 * 前の版なら retry にし、次の夜に取り直す
 */
export function rewrittenAfterRaceDay(raceId, lastModifiedIso) {
  const ms = Date.parse(lastModifiedIso ?? "");
  const nextJstMidnight = Date.parse(`${raceId.slice(0, 10)}T00:00:00+09:00`) + 86400000;
  return Number.isFinite(ms) && ms >= nextJstMidnight;
}

/**
 * 本体の行を、取り直した版で「埋めるだけ」か（純関数）。新しい版が計測ありで、保存の（艇, 項目）を全部含み、保存の NULL でない値が
 * 全部同じときだけ true。外れる版を書くと deleteStaleValues が保存の値を消し、発走前の値は戻せない（審査 2026-12-01 の P1）
 * @param {Array<{boat_number: number, kind: string, value: number|string|null}>} storedValues
 * @param {ReturnType<import("./oritenParser.js").parseOritenText>} parsed
 */
export function isFillOnly(storedValues, parsed) {
  if (parsed?.status !== ORITEN_STATUSES.measured) return false;
  const now = new Map(parsed.rows.flatMap((r) => parsed.labels.map((l, i) => [`${r.boatNumber}|${l}`, r.values[i]])));
  return storedValues.every((v) => {
    const key = `${v.boat_number}|${v.kind}`;
    return now.has(key) && (v.value === null || now.get(key) === Number(v.value));
  });
}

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

/** nightId（JST の日付）の夜の始まり（JST 23:00 の瞬間、ISO） */
export function nightStartOf(nightId, policy = ORITEN_BACKFILL_POLICY) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(nightId))) throw new Error(`夜の日付の形式が不正です: ${nightId}`);
  return new Date(Date.parse(`${nightId}T00:00:00Z`) + policy.windowStartMin * 60000 - JST_OFFSET_MS).toISOString();
}

/** 今の段の1夜の上限（null は窓で取れるだけ） */
export function nightlyCapOf(ramp, policy = ORITEN_BACKFILL_POLICY) {
  return policy.nightlyCaps[ramp?.stage ?? 0] ?? null;
}

/** 今夜にあと何件取れるか（今夜の試行の数が読めないときは呼び出し側が取らない）。1起動の上限も掛ける。cap が null なら1起動の上限だけ */
export function remainingBudget(triedTonight, cap, policy = ORITEN_BACKFILL_POLICY) {
  if (!Number.isInteger(triedTonight) || triedTonight < 0) {
    throw new Error(`今夜の試行の数が整数ではありません: ${String(triedTonight)}`);
  }
  if (cap === null) return policy.perRunLimit;
  return Math.max(0, Math.min(policy.perRunLimit, cap - triedTonight));
}

/** 1起動の始めから runDeadlineSec を過ぎたか（新しい1件を始めない） */
export function pastRunDeadline(startedMs, nowMs, policy = ORITEN_BACKFILL_POLICY) {
  return nowMs - startedMs >= policy.runDeadlineSec * 1000;
}

/**
 * 1夜の上限の段（cursor.ramp）。夜が変わった最初の live の起動で前の夜を締める（審査 2026-11-30）。
 *   stopped（429・503・ブレーカーで夜を止めた・自分で off にした）→ 段0。そのときの段を ceilingStage に残し、以後は
 *     その一つ下までしか登らない（同じ段で 429 を受けて往復しない。外すのはオーナーが cursor から消す）
 *   troubled（異常の起動があった）か、上限に届かなかった → cleanNights 0（段はそのまま）
 *   それ以外 → cleanNights+1、cleanNightsToStepUp に届けば1段上げる
 * prevTried は前の夜の台帳の数（締めの時点で DB から数える。起動の中の印は error の起動で保存されないため）。
 * 締めた起動が後で error になると締めは保存されず、次の起動が締め直す。そのとき今夜の失敗が前の夜に混ざるが、止める向きなので許す
 * @param {{stage:number, cleanNights:number, nightId:string|null, stopped:boolean, troubled:boolean, ceilingStage:number|null}|null|undefined} prev
 * @param {{nightId: string, prevTried: number|null, troubled: boolean}} p
 */
export function nextRamp(prev, { nightId, prevTried, troubled }, policy = ORITEN_BACKFILL_POLICY) {
  const r = { stage: 0, cleanNights: 0, nightId: null, stopped: false, troubled: false, ceilingStage: null, ...(prev ?? {}) };
  if (r.nightId === nightId) return { ...r, troubled: r.troubled || troubled };
  const closed = r.nightId === null ? r : closeNight(r, prevTried, policy);
  return { stage: closed.stage, cleanNights: closed.cleanNights, nightId, stopped: false, troubled, ceilingStage: closed.ceilingStage };
}

/** 前の夜を締めた段・続いた夜・上の止め（nextRamp の注釈） */
function closeNight(r, prevTried, policy) {
  if (r.stopped) {
    const ceilingStage = r.ceilingStage === null ? r.stage : Math.min(r.ceilingStage, r.stage);
    return { stage: 0, cleanNights: 0, ceilingStage };
  }
  const cap = nightlyCapOf(r, policy);
  const full = cap === null || (Number.isInteger(prevTried) && prevTried >= cap);
  const cleanNights = r.troubled || !full ? 0 : r.cleanNights + 1;
  const top = r.ceilingStage === null ? policy.nightlyCaps.length - 1 : Math.max(0, r.ceilingStage - 1);
  if (cleanNights >= policy.cleanNightsToStepUp && r.stage < top) {
    return { stage: r.stage + 1, cleanNights: 0, ceilingStage: r.ceilingStage };
  }
  return { stage: r.stage, cleanNights, ceilingStage: r.ceilingStage };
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
 * withMeta（db-draft.md §3.1 の列が適用済み）のときだけ、レースの行に元の情報（Last-Modified・内容のハッシュ・パーサーの版）を足す。
 * @param {{raceId: string, fetchedAt: string, kbLastDate: string, withMeta?: boolean, lastModified?: string|null}} p
 */
export function buildKbExtraRows(parsed, { raceId, fetchedAt, kbLastDate, withMeta = false, lastModified = null }) {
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
    ...(withMeta
      ? { source_last_modified: lastModified, content_hash: computeOritenHash(parsed), parser_version: parsed.parserVersion }
      : {}),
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

/**
 * 会場ごとの「1日まるごと 403」の続き（設計 §5。今の公開マップを過去に当てると、当時非公開の会場は全部 403 になる）。
 * byVenue は今日の {jo: {targets, ok}}、streaks は今までの {jo: 続いた日}。続きが venueEmptyDaysToPause に届いた会場を返す。
 */
export function closeVenueDays(streaks, byVenue, policy = ORITEN_BACKFILL_POLICY) {
  const next = { ...streaks };
  for (const [jo, { targets, ok }] of Object.entries(byVenue)) {
    if (ok > 0) next[jo] = 0;
    else if (targets >= policy.venueDayMinTargets) next[jo] = (next[jo] ?? 0) + 1;
  }
  const paused = Object.keys(next).filter((jo) => next[jo] >= policy.venueEmptyDaysToPause);
  return { streaks: next, paused };
}

/**
 * 5xx・時間切れ・形の違う本文で起動を止めるとき、off にするか。数は共通ラッパの consecutive_failures（失敗の記録で1足す。
 * cursor は失敗のとき保存されないので使わない、cronWrapper.js の run の注釈）。今回の失敗を足して上限に届けば off。
 */
export function shouldStopOnError(consecutiveFailures, policy = ORITEN_BACKFILL_POLICY) {
  return (consecutiveFailures ?? 0) + 1 >= policy.errorStreakToStop;
}
