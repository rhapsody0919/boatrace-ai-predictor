/**
 * 結果のページ（raceresult）の気象の取り直し（段2a）のジョブ。api/cron/raceresult-backfill.js が共通ラッパの run で呼ぶ。
 * 設計: docs/design/past-data-backfill/weather-racelist-backfill.md。判断は plan.js と段1の oritenBackfillPlan.js（policy を渡す）、DB は io.js。
 *
 * live: 本体の期の前半（2025-12-03〜2026-09-18）を新しい日から、気象の欠けたレースの結果のページを2秒おきに取り、
 *   race_result_weather に1行ずつ書き、台帳 backfill_progress（source=raceresult）を進める。窓は JST 03:00〜04:50（racer_profiles の朝は外）。
 *   書き先の表が無いうちは何もしない（table_missing）。
 * shadow: V0（設計 §5）。どのデータの表にも書かない。
 * 止め方（自分で off にするときも outcome ok で返し cursor を残す。共通ラッパは error のとき cursor を保存しない）:
 *   403（パスのブレーカー）・取り直し（retry）が続けて24件・取得の異常の起動が3回続く → ジョブ自身を off（再開はオーナー）。
 *   429・503・ホストのブレーカー → 今夜を止める。
 */
import { BreakerOpenError } from "../scrapeJobs/circuitBreaker.js";
import { createPacer } from "../boatcast/boatcastClient.js";
import * as base from "../boatcast/oritenBackfillPlan.js";
import * as plan from "./plan.js";
import * as defaultIo from "./io.js";

export const RACERESULT_BACKFILL_JOB = "raceresult_backfill";
const P = plan.RACERESULT_BACKFILL_POLICY;
const RETRY_STREAK_LIMIT = 24; // 目安（根拠なし）。ページの作りが変わると全部が retry になるので続けて24件で止める
const DAY_MS = 86400000;
const shiftDay = (d, days) => new Date(Date.parse(`${d}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export const initialCursor = () => ({ date: P.lastDate, order: "desc", retryStreak: 0, stoppedNight: null });

/** 1件取る（throw しない）。403 のパスのキーは breakerKey、通信の失敗は timedOut */
async function fetchOne(env, raceId) {
  await env.pacer.wait();
  try {
    const res = await env.ctx.politeFetch(plan.raceresultUrl(raceId));
    return { status: res.status, conditions: res.status === 200 ? plan.parseWeather(await res.text()) : null };
  } catch (error) {
    if (error instanceof BreakerOpenError) return { status: null, breakerKey: error.hostKey, error: error.message };
    return { status: null, timedOut: true, error: error?.message ?? String(error) };
  }
}

/** 止めるべき応答か。off は自分を止める、stop_night は今夜だけ、error は起動の失敗として数える */
function stopFor(kind, res, raceId) {
  const detail = res.error ?? `HTTP ${res.status}（${raceId}）`;
  if (kind === "off") return { off: `raceresult が拒否されました（${raceId}、${res.breakerKey ?? `HTTP ${res.status}`}）` };
  return kind === "stop_night" || kind === "error" ? { stop: kind, detail } : null;
}

function report(env, run, extra = {}) {
  const { cursor, win } = env;
  const until = new Date(env.ctx.now().getTime() + DAY_MS).toISOString();
  const alerts = [
    extra.selfStopped && { key: "self_stopped", text: `結果の気象の取り直しが自分を off にしました（再開はオーナー）: ${extra.selfStopped}`, until },
    cursor.stoppedNight && cursor.stoppedNight === win.nightId && { key: "stopped_night", text: `結果の気象の取り直しを ${cursor.stoppedNight} の夜は止めました（${cursor.stopReason ?? "429・503・ブレーカー"}）`, until },
  ].filter(Boolean);
  const ramp = cursor.ramp ? { ...cursor.ramp, cap: base.nightlyCapOf(cursor.ramp, P) } : null;
  return { rowsWritten: run?.rowsWritten ?? 0, rowsParsed: run?.done ?? 0, report: { ...(run ?? {}), date: cursor.date, ramp, ...extra, alerts }, cursor };
}

const haltTonight = (env, reason) => {
  Object.assign(env.cursor, { stoppedNight: env.win.nightId, stopReason: reason });
  if (env.cursor.ramp) env.cursor.ramp = { ...env.cursor.ramp, stopped: true };
};

async function turnOff(env, run, reason, extra = {}) {
  if (env.cursor.ramp) env.cursor.ramp = { ...env.cursor.ramp, stopped: true };
  await env.io.setModeOff(env.ctx.client, RACERESULT_BACKFILL_JOB, reason);
  return report(env, run, { ...extra, selfStopped: reason });
}

/** 起動の終わり。止める理由があれば止め方を決め、取得の異常（error）は3回続いたら off、それまでは失敗として返す */
async function conclude(env, run, stop, extra = {}) {
  if (stop?.off) return turnOff(env, run, stop.off, extra);
  if (stop?.stop === "stop_night") haltTonight(env, stop.detail);
  if (stop?.stop !== "error") return report(env, run, { ...extra, stop: stop?.stop ?? null });
  const repeated = base.shouldStopOnError(env.ctx.state?.consecutive_failures, P);
  return repeated ? turnOff(env, run, `取得の異常（5xx・時間切れ）の起動が${P.errorStreakToStop}回続きました: ${stop.detail}`, extra) : { outcome: "error", error: `raceresult_backfill: ${stop.detail}` };
}

/** 前の夜までの数で段を決め、今夜の残りを env.budget に置く */
async function setBudget(env) {
  const { ctx, cursor, win, io } = env;
  const prevId = cursor.ramp?.nightId;
  let prevTried = null;
  if (prevId && prevId !== win.nightId) {
    const from = base.nightStartOf(prevId, P);
    prevTried = await io.countTriedSince(ctx.client, from, new Date(Date.parse(from) + DAY_MS).toISOString());
  }
  const troubled = (ctx.state?.consecutive_failures ?? 0) > 0;
  cursor.ramp = base.nextRamp(cursor.ramp, { nightId: win.nightId, prevTried, troubled }, P);
  env.budget = base.remainingBudget(await io.countTriedSince(ctx.client, win.nightStart), base.nightlyCapOf(cursor.ramp, P), P);
}

/** 動かない理由（窓の外・今夜は止めた・表が無い・上限）。無ければ null。live では段と今夜の残りも決める */
async function skipReason(env) {
  const { ctx, cursor, win } = env;
  if (!win.inWindow) return "outside_window";
  if (cursor.stoppedNight === win.nightId) return "stopped_tonight";
  if (ctx.mode !== "live") return cursor.v0?.phase === "done" ? "v0_done" : null;
  if (!(await env.io.hasWeatherTable(ctx.client))) return "table_missing";
  await setBudget(env);
  return env.budget === 0 ? "nightly_cap" : null;
}

/** 次の1件。retry の列が先、尽きたら cursor の日から古い方へ。範囲の前に出たら null */
async function pull(env, run) {
  const c = env.cursor;
  while (run.queue.length === 0) {
    if (!run.retriesFirst) c.date = shiftDay(c.date, -1);
    run.retriesFirst = false;
    if (c.date < P.firstDate) return null;
    run.queue = (await env.io.listTargets(env.ctx.client, c.date)).targets;
  }
  return run.queue.shift();
}

async function handle(env, run, { raceId, prev }) {
  const res = await fetchOne(env, raceId);
  run.tried += 1;
  const kind = plan.classifyResponse(res);
  const stop = stopFor(kind, res, raceId);
  if (stop) return stop;
  const done = kind === "done";
  const nowIso = env.ctx.now().toISOString();
  if (done) run.rowsWritten += await env.io.writeWeather(env.ctx.client, plan.buildWeatherRow(raceId, res.conditions, nowIso));
  const error = done ? null : "気象が読めない";
  const row = plan.nextProgressRow(prev, { raceId, decision: kind, httpStatus: res.status, error, nowIso });
  await env.io.upsertProgress(env.ctx.client, row);
  run[row.status] += 1;
  const streak = done ? 0 : (env.cursor.retryStreak ?? 0) + 1;
  env.cursor.retryStreak = streak;
  return streak >= RETRY_STREAK_LIMIT ? { off: `取り直し（retry）が${RETRY_STREAK_LIMIT}件続きました（${raceId}、${error}）` } : null;
}

async function runLive(env) {
  const { ctx, io } = env;
  const run = { tried: 0, done: 0, retry: 0, failed: 0, rowsWritten: 0, retriesFirst: true };
  run.queue = (await io.listRetries(ctx.client, env.win.nightStart, env.budget)).map((r) => ({ ...r, retry: true }));
  let stop = null;
  while (!stop && run.tried < env.budget && !env.late()) {
    const item = await pull(env, run);
    if (!item) break;
    stop = await handle(env, run, item);
  }
  delete run.queue;
  return conclude(env, run, stop);
}

/** V0 の次のレース（日ごとに本体にあるレースから間隔をあけて選ぶ）。尽きたら null */
async function nextV0(env, v0, day) {
  const days = plan.v0Days();
  while (v0.i < days.length) {
    const { date, k } = days[v0.i];
    if (day.date !== date) Object.assign(day, { date, ids: plan.pickSpread(await env.io.listStoredRaceIds(env.ctx.client, date), k) });
    if (v0.j < day.ids.length) return day.ids[v0.j++];
    Object.assign(v0, { i: v0.i + 1, j: 0 });
  }
  return null;
}

/** shadow: V0（設計 §5）。数は cursor.v0 で持ち越し、1夜の上限を掛ける */
async function runV0(env) {
  const v0 = { phase: "a", i: 0, j: 0, a: {}, badPages: 0, ...(env.cursor.v0 ?? {}) };
  if (v0.night?.id !== env.win.nightId) v0.night = { id: env.win.nightId, n: 0 };
  env.cursor.v0 = v0;
  const run = { tried: 0 };
  const day = {};
  const budget = Math.min(plan.V0_POLICY.perRunLimit, plan.V0_POLICY.nightlyCap - v0.night.n);
  let stop = null;
  while (!stop && run.tried < budget && !env.late()) {
    const raceId = await nextV0(env, v0, day);
    if (!raceId) {
      v0.phase = "done";
      break;
    }
    const res = await fetchOne(env, raceId);
    run.tried += 1;
    v0.night.n += 1;
    const kind = plan.classifyResponse(res);
    stop = stopFor(kind, res, raceId);
    if (kind === "retry") v0.badPages += 1;
    if (kind === "done") v0.a = plan.tallyV0(v0.a, raceId, await env.io.listStoredRow(env.ctx.client, raceId), res.conditions);
  }
  return conclude(env, run, stop, { v0: { phase: v0.phase, verdicts: plan.v0WeatherVerdicts(v0.a.cols), a: v0.a, badPages: v0.badPages } });
}

/**
 * @param {{mode: string, now: () => Date, politeFetch: Function, client: object, state: {cursor?: object, consecutive_failures?: number}|null, shouldStop: () => boolean}} ctx
 * @param {{io?: object, pacer?: {wait: () => Promise<void>}}} [deps] 試験で差し替える
 */
export async function runRaceresultBackfill(ctx, deps = {}) {
  const startedMs = ctx.now().getTime();
  const env = {
    ctx,
    io: deps.io ?? defaultIo,
    cursor: { ...initialCursor(), ...(ctx.state?.cursor ?? {}) },
    win: plan.windowOf(ctx.now()),
    late: () => ctx.shouldStop() || base.pastRunDeadline(startedMs, ctx.now().getTime(), P),
  };
  const skipped = await skipReason(env);
  if (skipped) return report(env, null, { skipped });
  env.pacer = deps.pacer ?? createPacer({ minIntervalMs: plan.intervalOf(ctx.mode === "live" ? env.cursor.ramp : null) });
  return ctx.mode === "live" ? runLive(env) : runV0(env);
}
