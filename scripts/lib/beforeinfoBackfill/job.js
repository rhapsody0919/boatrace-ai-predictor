/**
 * 直前情報（beforeinfo）の過去分の取り込み（段3）のジョブ。api/cron/beforeinfo-backfill.js が共通ラッパの run で呼ぶ。
 * 設計: docs/design/past-data-backfill/beforeinfo-backfill.md。判断は plan.js と段1の oritenBackfillPlan.js（policy を渡す）、DB は io.js。
 *
 * live: kb の期間（2019-04-01〜2025-12-02）を新しい日から（案B）、1レース1ページを2秒おきに取り、kb_archive_extra（source=beforeinfo）へ書き、
 *   台帳 backfill_progress を進める。db-draft §3.2 の列が無ければ取らない。
 * shadow: V0（設計 §6）。どのデータの表にも書かない。
 * 止め方（自分で off にするときも outcome ok で返し cursor を残す。共通ラッパは error のとき cursor を保存しない）:
 *   403（共通の politeFetch がパスのブレーカーを開き BreakerOpenError を投げる）・スタート展示の無い日がまるごと2日・取得の異常（5xx・時間切れ）の
 *   起動が3回続く → ジョブ自身を off、report.selfStopped に理由（再開はオーナー）。429・503・ホストのブレーカー → 今夜を止める。
 */
import { BreakerOpenError } from "../scrapeJobs/circuitBreaker.js";
import { createPacer } from "../boatcast/boatcastClient.js";
import * as base from "../boatcast/oritenBackfillPlan.js";
import { parseBeforeInfoPage } from "../beforeInfoParser.js";
import * as plan from "./plan.js";
import * as defaultIo from "./io.js";

export const BEFOREINFO_BACKFILL_JOB = "beforeinfo_backfill";
const P = plan.BEFOREINFO_BACKFILL_POLICY;
const V = plan.V0_POLICY;
const prevDay = (d) => new Date(Date.parse(`${d}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

// order: 取る向き。案B で古い順→新しい順に変えた。向きの印の無い cursor（旧コードが保存した物）は取らない（審査 2026-12-08 の P2-1）
export const initialCursor = () => ({ date: P.lastDate, order: "desc", targets: 0, ok: 0, emptyDays: 0, stoppedNight: null });

/** 1件取る（throw しない）。ブレーカーは breakerKey（403 ならパスのキー）、通信の失敗は timedOut */
async function fetchOne(env, raceId) {
  await env.pacer.wait();
  try {
    const res = await env.ctx.politeFetch(plan.beforeinfoUrl(raceId));
    const parsed = res.status === 200 ? parseBeforeInfoPage(await res.text()) : null;
    return { status: res.status, parsed, boats: parsed?.boats.length ?? null };
  } catch (error) {
    if (error instanceof BreakerOpenError) return { status: null, breakerKey: error.hostKey, error: error.message };
    return { status: null, timedOut: true, error: error?.message ?? String(error) };
  }
}

function result(env, run, extra = {}) {
  const { cursor, win } = env;
  const until = new Date(env.ctx.now().getTime() + 86400000).toISOString();
  const alerts = [];
  if (extra.selfStopped) alerts.push({ key: "self_stopped", text: `直前情報の過去分の取り込みが自分を off にしました（再開はオーナー）: ${extra.selfStopped}`, until });
  if (cursor.stoppedNight && cursor.stoppedNight === win.nightId) alerts.push({ key: "stopped_night", text: `直前情報の過去分の取り込みを ${cursor.stoppedNight} の夜は止めました（${cursor.stopReason ?? "429・503・ブレーカー"}）`, until });
  const ramp = cursor.ramp ? { ...cursor.ramp, cap: base.nightlyCapOf(cursor.ramp, P) } : null;
  return { rowsWritten: run?.rowsWritten ?? 0, rowsParsed: run?.done ?? 0, report: { ...(run ?? {}), date: cursor.date, ramp, ...extra, alerts }, cursor };
}

function markStopped(env, night, reason = null) {
  if (night) Object.assign(env.cursor, { stoppedNight: env.win.nightId, stopReason: reason });
  if (env.cursor.ramp) env.cursor.ramp = { ...env.cursor.ramp, stopped: true };
}

async function selfOff(env, run, reason, extra = {}) {
  markStopped(env, false);
  await env.io.setModeOff(env.ctx.client, BEFOREINFO_BACKFILL_JOB, reason);
  return result(env, run, { ...extra, selfStopped: reason });
}

/** 止めの判断から返り値を作る（off・今夜を止める・error。続けて3回目の error は off） */
async function finish(env, run, stop, extra = {}) {
  if (stop?.off) return selfOff(env, run, stop.off, extra);
  if (stop?.stop === "stop_night") markStopped(env, true, stop.detail);
  if (stop?.stop !== "error") return result(env, run, { ...extra, stop: stop?.stop ?? null });
  if (base.shouldStopOnError(env.ctx.state?.consecutive_failures, P)) {
    return selfOff(env, run, `取得の異常（5xx・時間切れ）の起動が${P.errorStreakToStop}回続きました: ${stop.detail}`, extra);
  }
  return { outcome: "error", error: `beforeinfo_backfill: ${stop.detail}` };
}

/** 応答の判断を止めの形にする。止めないなら null */
function stopOf(decision, res, raceId) {
  if (decision === "off") return { off: `beforeinfo が拒否されました（${raceId}、${res.breakerKey ?? `HTTP ${res.status}`}）` };
  if (decision === "stop_night" || decision === "error") return { stop: decision, detail: res.error ?? `HTTP ${res.status}（${raceId}）` };
  return null;
}

/** 夜の段を決め、今夜の残りを env.budget に置く（段1の openRamp と同じ。前の夜は台帳の数で締める） */
async function openRamp(env) {
  const { ctx, cursor, win } = env;
  const prevId = cursor.ramp?.nightId ?? null;
  let prevTried = null;
  if (prevId !== null && prevId !== win.nightId) {
    const start = base.nightStartOf(prevId, P);
    prevTried = await env.io.countTriedSince(ctx.client, start, new Date(Date.parse(start) + 86400000).toISOString());
  }
  cursor.ramp = base.nextRamp(cursor.ramp, { nightId: win.nightId, prevTried, troubled: (ctx.state?.consecutive_failures ?? 0) > 0 }, P);
  env.budget = base.remainingBudget(await env.io.countTriedSince(ctx.client, win.nightStart), base.nightlyCapOf(cursor.ramp, P), P);
}

async function preflight(env) {
  const { ctx, cursor, win } = env;
  if (!win.inWindow) return result(env, null, { skipped: "outside_window" });
  if (env.savedOrder !== undefined && env.savedOrder !== "desc") {
    const text = "直前情報の過去分: 取る向きの印の無い cursor が残っています（旧コードの保存。新しい日から取るので、cursor を消してから再開）";
    return { ...result(env, null, { skipped: "cursor_order_mismatch" }), report: { skipped: "cursor_order_mismatch", alerts: [{ key: "cursor_order", text, until: new Date(ctx.now().getTime() + 86400000).toISOString() }] } };
  }
  if (cursor.stoppedNight === win.nightId) return result(env, null, { skipped: "stopped_tonight" });
  if (ctx.mode !== "live") return cursor.v0?.phase === "done" ? result(env, null, { skipped: "v0_done" }) : null;
  if (!(await env.io.hasBeforeinfoColumns(ctx.client))) return result(env, null, { skipped: "columns_missing" });
  await openRamp(env);
  return env.budget === 0 ? result(env, null, { skipped: "nightly_cap" }) : null;
}

/** 次の1件。retry を先に、尽きたら cursor の日から（日は新しい方から古い方へ進む）。{item}・{done}・{off} */
async function nextItem(env, run) {
  const c = env.cursor;
  for (;;) {
    if (run.queue.length) return { item: run.queue.shift() };
    if (!run.inRetries) {
      const day = base.closeDay(c.emptyDays, c, P);
      if (day.stop) return { off: `${c.date} までの${day.emptyDays}日、スタート展示のあるページが1件もありませんでした` };
      Object.assign(c, { emptyDays: day.emptyDays, date: prevDay(c.date), targets: 0, ok: 0 });
    }
    run.inRetries = false;
    if (c.date < P.firstDate) return { done: true };
    const { targets, raceCount } = await env.io.listTargets(env.ctx.client, c.date);
    if (raceCount === 0) run.warnings.push(`${c.date} は race_facts に結果のあるレースが0件`);
    run.queue = targets;
  }
}

async function handleOne(env, run, { raceId, prev, retry }) {
  const res = await fetchOne(env, raceId);
  run.tried += 1;
  const decision = plan.classifyResponse(res);
  const stop = stopOf(decision, res, raceId);
  if (stop) return stop;
  const nowIso = env.ctx.now().toISOString();
  if (decision === "done") run.rowsWritten += await env.io.writeKbExtra(env.ctx.client, plan.buildKbExtraRows(res.parsed, { raceId, fetchedAt: nowIso }));
  const error = decision === "retry" ? `${res.boats}艇しか読めない` : decision === "no_file" ? "艇の無いページ" : null;
  const row = plan.nextProgressRow(prev, { raceId, decision, httpStatus: res.status, error, nowIso });
  await env.io.upsertProgress(env.ctx.client, row);
  run[row.status] += 1;
  if (decision === "done" && !res.parsed.start_exhibition.published) run.noStart = (run.noStart ?? 0) + 1;
  if (!retry) Object.assign(env.cursor, { targets: env.cursor.targets + 1, ok: env.cursor.ok + (res.parsed?.start_exhibition.published ? 1 : 0) });
  return null;
}

async function drain(env, run) {
  while (run.tried < env.budget && !env.late()) {
    const next = await nextItem(env, run);
    if (next.off || next.done) return next.off ? next : null;
    const stop = await handleOne(env, run, next.item);
    if (stop) return stop;
  }
  return null;
}

/** V0 の次のレース（(a) 本体と比べる日 → (b) K と比べる日）。尽きたら null。日のレースの並びは run に置いて読み直さない */
async function nextV0Race(env, run, v0) {
  for (;;) {
    const days = v0.phase === "a" ? plan.v0StoredDays() : plan.v0KbDays();
    if (v0.i >= days.length) {
      if (v0.phase === "b") return null;
      Object.assign(v0, { phase: "b", i: 0, j: 0 });
      continue;
    }
    const { date, k } = days[v0.i];
    if (run.day !== `${v0.phase}${date}`) {
      const ids = v0.phase === "a" ? await env.io.listStoredRaceIds(env.ctx.client, date) : await env.io.listKbRaces(env.ctx.client, date);
      Object.assign(run, { day: `${v0.phase}${date}`, ids: plan.pickSpread(ids, k) });
    }
    if (v0.j < run.ids.length) return run.ids[v0.j++];
    Object.assign(v0, { i: v0.i + 1, j: 0 });
  }
}

/** shadow: V0（設計 §6）。数は cursor.v0.night で数え、1夜の上限を掛ける */
async function shadowV0(env) {
  const v0 = { phase: "a", i: 0, j: 0, a: {}, b: {}, badPages: 0, ...(env.cursor.v0 ?? {}) };
  if (v0.night?.id !== env.win.nightId) v0.night = { id: env.win.nightId, n: 0 };
  env.cursor.v0 = v0;
  const run = { tried: 0 };
  const budget = Math.min(V.perRunLimit, V.nightlyCap - v0.night.n);
  let stop = null;
  while (!stop && run.tried < budget && !env.late()) {
    const raceId = await nextV0Race(env, run, v0);
    if (!raceId) {
      v0.phase = "done";
      break;
    }
    const res = await fetchOne(env, raceId);
    Object.assign(run, { tried: run.tried + 1 });
    v0.night.n += 1;
    const decision = plan.classifyResponse(res);
    stop = stopOf(decision, res, raceId);
    if (stop || decision === "retry" || decision === "no_file") {
      v0.badPages += stop ? 0 : 1;
      continue;
    }
    if (v0.phase === "a") v0.a = plan.tallyStored(v0.a, raceId, await env.io.listStoredRows(env.ctx.client, raceId), res.parsed);
    else v0.b = plan.tallyKb(v0.b, await env.io.listKbBoats(env.ctx.client, raceId), res.parsed, raceId.slice(0, 4));
  }
  return finish(env, run, stop, { v0: { phase: v0.phase, verdicts: plan.v0Verdicts(v0.a.cols), a: v0.a, b: v0.b, badPages: v0.badPages } });
}

/**
 * @param {{mode: string, now: () => Date, politeFetch: Function, client: object, state: {cursor?: object, consecutive_failures?: number}|null, shouldStop: () => boolean}} ctx
 * @param {{io?: object, pacer?: {wait: () => Promise<void>}}} [deps] 試験で差し替える
 */
export async function runBeforeinfoBackfill(ctx, deps = {}) {
  const startedMs = ctx.now().getTime();
  const env = {
    ctx,
    io: deps.io ?? defaultIo,
    cursor: { ...initialCursor(), ...(ctx.state?.cursor ?? {}) },
    savedOrder: ctx.state?.cursor ? (ctx.state.cursor.order ?? null) : undefined,
    win: base.nightWindow(ctx.now(), plan.windowPolicyFor(ctx.now())),
    late: () => ctx.shouldStop() || base.pastRunDeadline(startedMs, ctx.now().getTime(), P),
  };
  const gate = await preflight(env);
  if (gate) return gate;
  // 間隔は段で決める（shadow は段0の間隔）。リースで起動は重ならないので起動ごとに作る
  env.pacer = deps.pacer ?? createPacer({ minIntervalMs: plan.intervalOf(ctx.mode === "live" ? env.cursor.ramp : null) });
  if (ctx.mode !== "live") return shadowV0(env);
  const run = { tried: 0, done: 0, retry: 0, failed: 0, no_file: 0, rowsWritten: 0, warnings: [], inRetries: true };
  run.queue = (await env.io.listRetries(ctx.client, env.win.nightStart, env.budget)).map((r) => ({ ...r, retry: true }));
  const stop = await drain(env, run);
  delete run.queue;
  return finish(env, run, stop);
}
