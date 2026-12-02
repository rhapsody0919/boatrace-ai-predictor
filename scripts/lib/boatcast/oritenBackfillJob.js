/**
 * オリジナル展示（bc_oriten）の過去分の取り込み（段1）のジョブ。api/cron/boatcast-oriten-backfill.js が共通ラッパの run で呼ぶ。
 * 設計: docs/design/past-data-backfill/oriten-backfill.md。判断は oritenBackfillPlan.js、DB は oritenBackfillIo.js。
 *
 * live: 古い日（2024-03-11）から、1レース1ファイルを2.2秒おきに取り、kb の期間は kb_archive_extra、2025-12-03 以降は
 *   今の定時と同じ本体の表（processOritenRace。oritenJob.js は変えない）へ書き、台帳 backfill_progress を進める。
 * shadow: V0（oritenBackfillV0.js、設計 §6）。どのデータの表にも書かない。
 * 止め方（審査 2026-11-29 の指摘で、自分で off にするときも outcome ok で返し cursor を残す。共通ラッパは error のとき cursor を保存しない）:
 *   カナリア2つ（起動の始めと50件ごと）・1日まるごと空が2日・取得の異常の起動が3回続く（consecutive_failures）→ ジョブ自身を off、
 *   report.selfStopped に理由。429・503・開いたブレーカー → 今夜を止める（cursor.stoppedNight）。
 *   会場ごとに1日まるごと 403 が3日続いたら、その会場を休ませる（cursor.pausedVenues。再開はオーナーが cursor から消す）。
 */
import { BreakerOpenError } from "../scrapeJobs/circuitBreaker.js";
import { KB_LAST_DATE, MAIN_TABLES_START } from "../kbArchiveBoundary.js";
import { buildOritenUrl, checkCanary, fetchBoatcast, sharedPacer } from "./boatcastClient.js";
import { processOritenRace } from "./oritenJob.js";
import { parseOritenText } from "./oritenParser.js";
import { venueOfRaceId } from "./publicMap.js";
import * as plan from "./oritenBackfillPlan.js";
import * as defaultIo from "./oritenBackfillIo.js";
import { runV0, v0Verdict } from "./oritenBackfillV0.js";

export const ORITEN_BACKFILL_JOB = "boatcast_oriten_backfill";
const P = plan.ORITEN_BACKFILL_POLICY;

const addDay = (date) => new Date(Date.parse(`${date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
const jstYesterday = (now) => new Date(now.getTime() + 9 * 3600000 - 86400000).toISOString().slice(0, 10);

export function initialCursor() {
  return {
    date: P.oldestDate, targets: 0, ok: 0, emptyDays: 0, dayVenues: {}, venueStreaks: {}, pausedVenues: [],
    stoppedNight: null, oldestProbe: null,
  };
}

/** 1件取る。ブレーカーが開いていれば breakerOpen、通信の失敗は timedOut として返す（throw しない） */
async function fetchOne(url, deps) {
  try {
    const res = await fetchBoatcast(url, deps);
    return { ...res, parsed: res.status === 200 ? parseOritenText(res.text) : null };
  } catch (error) {
    if (error instanceof BreakerOpenError) return { status: null, breakerOpen: true, error: error.message };
    return { status: null, timedOut: true, error: error?.message ?? String(error) };
  }
}

const OVERLOAD = new Set([429, 503]);

/** カナリア2つ（bc_mst と、過去の日付で 200 を確かめた bc_oriten）。"breaker"・異常の理由・null（正常） */
async function canaryProblem(env) {
  let mst;
  try {
    mst = await env.canary(env.fetchDeps);
  } catch (error) {
    if (error instanceof BreakerOpenError) return "breaker";
    throw error;
  }
  // 429・503 はブロックでなく過負荷。off にせず、ブレーカーと同じく今夜を止める（審査 2026-11-30）
  if (!mst.ok) return OVERLOAD.has(mst.status) ? "breaker" : mst.detail;
  const oriten = await fetchOne(buildOritenUrl(P.canaryOritenRaceId), env.fetchDeps);
  if (oriten.breakerOpen || OVERLOAD.has(oriten.status)) return "breaker";
  if (oriten.status !== 200 || oriten.parsed?.status !== "measured") {
    return `カナリア bc_oriten（${P.canaryOritenRaceId}）が HTTP ${oriten.status} でした`;
  }
  return null;
}

/**
 * 朝に知らせる物（last_report.alerts。監視の jobReportAlerts が読む）。cursor から毎回作るので、同じ夜の後の起動が
 * last_report を上書きしても消えない。自分で off にした後は起動しないので、そのときの alerts が残る（監視は off でも selfStopped を読む）
 */
function alertsOf(env, extra) {
  const { cursor, win } = env;
  const day = 24 * 3600000;
  const at = (ms) => new Date(env.ctx.now().getTime() + ms).toISOString();
  const alerts = [];
  if (extra.selfStopped) alerts.push({ key: "self_stopped", text: `過去分の取り込みが自分を off にしました（再開はオーナー）: ${extra.selfStopped}`, until: at(3 * day) });
  if (cursor.stoppedNight && cursor.stoppedNight === win.nightId) {
    alerts.push({ key: "stopped_night", text: `過去分の取り込みを ${cursor.stoppedNight} の夜は止めました（${cursor.stopReason ?? "429・503・ブレーカー"}）。次の夜は1夜の上限を段0（1,000件）に戻し、止めた段の一つ下までしか上げない。定時のオリジナル展示の1起動の上限が24時間半分になりえます`, until: at(day / 2) });
  }
  if (cursor.pausedVenues?.length) alerts.push({ key: "paused_venues", text: `過去分の取り込みで休ませている会場: ${cursor.pausedVenues.join(",")}（続けて全部 403。再開は cursor から消す）`, until: at(day) });
  return alerts;
}

function result(env, run, extra = {}) {
  return {
    rowsWritten: run?.rowsWritten ?? 0,
    rowsParsed: run?.done ?? 0,
    report: {
      ...(run ?? {}), date: env.cursor.date, pausedVenues: env.cursor.pausedVenues, oldestProbe: env.cursor.oldestProbe,
      ramp: env.cursor.ramp ? { ...env.cursor.ramp, cap: plan.nightlyCapOf(env.cursor.ramp) } : null, ...extra,
      alerts: alertsOf(env, extra),
    },
    cursor: env.cursor,
  };
}

/** 今夜を止めた・自分を off にした印。段の締めで段0に戻す（plan.nextRamp） */
function markStopped(env, { night }) {
  if (night) env.cursor.stoppedNight = env.win.nightId;
  if (env.cursor.ramp) env.cursor.ramp = { ...env.cursor.ramp, stopped: true };
}

async function selfOff(env, run, reason) {
  markStopped(env, { night: false });
  await env.io.setModeOff(env.ctx.client, ORITEN_BACKFILL_JOB, reason);
  return result(env, run, { selfStopped: reason });
}

/**
 * 今夜の段を決め、残りを env.budget に置く。夜が変わった最初の起動で、前の夜の数を台帳から数えて締める（起動の中の印は
 * error の起動で保存されないため）。troubled は、起動の始めに共通ラッパの consecutive_failures が0でないこと
 */
async function openRamp(env) {
  const { ctx, cursor, win } = env;
  const prevId = cursor.ramp?.nightId ?? null;
  let prevTried = null;
  if (prevId !== null && prevId !== win.nightId) {
    const start = plan.nightStartOf(prevId);
    prevTried = await env.io.countTriedSince(ctx.client, start, new Date(Date.parse(start) + 86400000).toISOString());
  }
  cursor.ramp = plan.nextRamp(cursor.ramp, { nightId: win.nightId, prevTried, troubled: (ctx.state?.consecutive_failures ?? 0) > 0 });
  env.budget = plan.remainingBudget(await env.io.countTriedSince(ctx.client, win.nightStart), plan.nightlyCapOf(cursor.ramp));
}

/** 取る前の関門。止めるならその返り値、進めるなら null（env.budget・env.withMeta を決める） */
async function preflight(env) {
  const { ctx, cursor, win } = env;
  if (!win.inWindow) return result(env, null, { skipped: "outside_window" });
  if (cursor.stoppedNight === win.nightId) return result(env, null, { skipped: "stopped_tonight" });
  if (cursor.v0?.phase === "done" && ctx.mode !== "live") return result(env, null, { skipped: "v0_done" });
  if (ctx.mode === "live") {
    await openRamp(env);
    if (env.budget === 0) return result(env, null, { skipped: "nightly_cap" });
  }
  const problem = await canaryProblem(env);
  if (problem === "breaker") {
    markStopped(env, { night: true });
    return result(env, null, { skipped: "breaker_open" });
  }
  if (problem) return selfOff(env, null, problem);
  if (ctx.mode === "live") env.withMeta = await env.io.hasMetaColumns(ctx.client);
  if (cursor.oldestProbe?.nightId !== win.nightId) {
    const probe = await fetchOne(buildOritenUrl(P.oldestProbeRaceId), env.fetchDeps);
    cursor.oldestProbe = { nightId: win.nightId, status: probe.status };
  }
  return null;
}

/** 200 のレースを書く。書いた行の数 */
async function writeRace(env, raceId, res) {
  const client = env.ctx.client;
  if (raceId.slice(0, 10) <= KB_LAST_DATE) {
    const rows = plan.buildKbExtraRows(res.parsed, {
      raceId, fetchedAt: env.ctx.now().toISOString(), kbLastDate: KB_LAST_DATE, withMeta: env.withMeta, lastModified: res.lastModified,
    });
    return env.io.writeKbExtra(client, rows);
  }
  const out = await processOritenRace({ raceId, race: { race_id: raceId }, mode: "live", fetchText: async () => res, client });
  if (out.outcome !== "ok") throw new Error(`本体の表への書き込みに失敗しました（${raceId}）: ${out.error ?? out.outcome}`);
  return out.rowsWritten ?? 0;
}

/** 1日の対象が尽きた。まるごと空の数え・会場の休み。off にするなら理由 */
function closeCurrentDay(env, run) {
  const { cursor } = env;
  const day = plan.closeDay(cursor.emptyDays, cursor);
  if (day.stop) return `${cursor.date} までの${day.emptyDays}日、対象のファイルが1件も取れませんでした`;
  const venues = plan.closeVenueDays(cursor.venueStreaks, cursor.dayVenues);
  const newly = venues.paused.filter((jo) => !cursor.pausedVenues.includes(jo));
  if (newly.length) run.warnings.push(`${cursor.date} までに会場 ${newly.join(",")} が続けて全部 403。休ませた`);
  Object.assign(cursor, {
    emptyDays: day.emptyDays, venueStreaks: venues.streaks, pausedVenues: [...cursor.pausedVenues, ...newly],
    date: addDay(cursor.date), targets: 0, ok: 0, dayVenues: {},
  });
  return null;
}

/** 次の1件。retry を先に、尽きたら cursor の日から。{item} か {done:true} か {off:理由} */
async function nextItem(env, run) {
  for (;;) {
    if (run.queue.length) return { item: run.queue.shift() };
    if (!run.inRetries) {
      const off = closeCurrentDay(env, run);
      if (off) return { off };
    }
    run.inRetries = false;
    if (env.cursor.date > env.lastDate) return { done: true };
    const { targets, raceCount } = await env.io.listTargets(env.ctx.client, env.cursor.date);
    if (raceCount === 0 && env.cursor.date <= KB_LAST_DATE) run.warnings.push(`${env.cursor.date} は race_facts に結果のあるレースが0件`);
    run.queue = targets.filter((t) => !env.cursor.pausedVenues.includes(venueOfRaceId(t.raceId)));
  }
}

/**
 * 本体に行のあるレースの取り直し（設計 §3、審査 2026-12-01）。書き直しの前の版なら "retry"、埋めるだけでない版なら "skip"
 * （書かずに done、warnings に出す）、本体に行が無い・そのまま書いてよいなら null
 */
async function refillGate(env, run, raceId, res) {
  if (raceId.slice(0, 10) < MAIN_TABLES_START) return null;
  const stored = await env.io.listStoredValues(env.ctx.client, [raceId]);
  if (stored.length === 0) return null;
  if (!plan.rewrittenAfterRaceDay(raceId, res.lastModified)) return "retry";
  if (plan.isFillOnly(stored, res.parsed)) return null;
  run.warnings.push(`${raceId} は本体の値を埋めるだけの版でないので書かない`);
  return "skip";
}

/** その日の会場ごとの対象・取れた数を数える（取り直しは数えない） */
function countDay(c, raceId, ok) {
  const jo = venueOfRaceId(raceId);
  const v = c.dayVenues[jo] ?? { targets: 0, ok: 0 };
  const hit = ok ? 1 : 0;
  c.dayVenues = { ...c.dayVenues, [jo]: { targets: v.targets + 1, ok: v.ok + hit } };
  Object.assign(c, { targets: c.targets + 1, ok: c.ok + hit });
}

/** 1件を取り、書き、台帳を進める。止めるなら "stop_night"・"error" */
async function handleOne(env, run, { raceId, prev, retry }) {
  const res = await fetchOne(buildOritenUrl(raceId), env.fetchDeps);
  run.tried += 1;
  let decision = plan.classifyResponse({ ...res, parsedStatus: res.parsed?.status ?? null });
  if (decision === "stop_night" || decision === "error") return { stop: decision, detail: res.error ?? `HTTP ${res.status}` };
  const refill = decision === "done" ? await refillGate(env, run, raceId, res) : null;
  if (refill === "retry") decision = "retry";
  if (decision === "done" && refill !== "skip") run.rowsWritten += await writeRace(env, raceId, res);
  const error = refill === "retry" ? `書き直しの前の版（Last-Modified ${res.lastModified ?? "なし"}）` : null;
  const row = plan.nextProgressRow(prev, { raceId, decision, httpStatus: res.status, error, nowIso: env.ctx.now().toISOString() });
  await env.io.upsertProgress(env.ctx.client, row);
  run[row.status] += 1;
  if (!retry) countDay(env.cursor, raceId, decision === "done");
  return decision === "stop_run" ? { stop: "error", detail: `形の違う本文（${raceId}）` } : {};
}

/** 取って書く輪。止めの判断 {stop, detail}・{off: 理由}・null（上限・時間・前日まで終えた） */
async function drain(env, run) {
  const late = () => env.ctx.shouldStop() || plan.pastRunDeadline(env.startedMs, env.ctx.now().getTime());
  while (run.tried < env.budget && !late()) {
    if (run.tried > 0 && run.tried % P.canaryEvery === 0) {
      const p = await canaryProblem(env);
      if (p === "breaker") return { stop: "stop_night", detail: "カナリアが 429・503・開いたブレーカー" };
      if (p) return { off: p };
    }
    const next = await nextItem(env, run);
    if (next.off || next.done) return next.off ? next : null;
    const out = await handleOne(env, run, next.item);
    if (out.stop) return out;
  }
  return null;
}

/** shadow: V0（oritenBackfillV0.js）。どのデータの表にも書かない */
async function shadowV0(env) {
  const out = await runV0(env, { fetchOne, canaryProblem });
  const run = { tried: out.tried };
  const v0 = env.cursor.v0;
  const report = { v0: { phase: v0.phase, a: { ...v0.a, ...v0Verdict(v0.a) }, b: v0.b } };
  if (out.stop === "off") {
    const off = await selfOff(env, run, out.detail);
    return { ...off, report: { ...off.report, ...report } };
  }
  if (out.stop === "error") return finish(env, run, { stop: "error", detail: out.detail });
  if (out.stop === "stop_night") Object.assign(env.cursor, { stoppedNight: env.win.nightId, stopReason: out.detail });
  return result(env, run, { ...report, stop: out.stop ?? null });
}

/** 止めの判断から返り値を作る */
async function finish(env, run, stop) {
  if (stop?.off) return selfOff(env, run, stop.off);
  if (stop?.stop === "stop_night") {
    markStopped(env, { night: true });
    env.cursor.stopReason = stop.detail;
  }
  if (stop?.stop !== "error") return result(env, run, { stop: stop?.stop ?? null });
  if (plan.shouldStopOnError(env.ctx.state?.consecutive_failures)) {
    return selfOff(env, run, `取得の異常（5xx・時間切れ・形の違う本文）の起動が${P.errorStreakToStop}回続きました: ${stop.detail}`);
  }
  return { outcome: "error", error: `oriten_backfill: ${stop.detail}` };
}

/**
 * @param {{mode: string, now: () => Date, politeFetch: Function, client: object, state: {cursor?: object, consecutive_failures?: number}|null, shouldStop: () => boolean}} ctx
 * @param {{io?: object, pacer?: {wait: () => Promise<void>}, canary?: Function}} [deps] 試験で差し替える
 */
export async function runOritenBackfill(ctx, deps = {}) {
  const now = ctx.now();
  const env = {
    ctx,
    io: deps.io ?? defaultIo,
    canary: deps.canary ?? checkCanary,
    fetchDeps: { fetchImpl: ctx.politeFetch, pacer: deps.pacer ?? sharedPacer },
    cursor: { ...initialCursor(), ...(ctx.state?.cursor ?? {}) },
    win: plan.nightWindow(now),
    startedMs: now.getTime(),
    lastDate: jstYesterday(now),
  };
  const gate = await preflight(env);
  if (gate) return gate;
  if (ctx.mode !== "live") return shadowV0(env);
  const run = { tried: 0, done: 0, retry: 0, failed: 0, rowsWritten: 0, warnings: [], inRetries: true };
  run.queue = (await env.io.listRetries(ctx.client, env.win.nightStart, env.budget)).map((r) => ({ ...r, retry: true }));
  const stop = await drain(env, run);
  delete run.queue;
  return finish(env, run, stop);
}
