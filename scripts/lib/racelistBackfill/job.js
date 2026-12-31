/**
 * 出走表の取り直し（段4）のジョブ。api/cron/racelist-backfill.js が共通ラッパの run で呼ぶ。
 * 設計: docs/design/past-data-backfill/weather-racelist-backfill.md。判断は plan.js と段1の oritenBackfillPlan.js（policy を渡す）、DB は io.js。
 *
 * live: 本体の期（2025-12-03〜2026-09-30）を新しい日から、欠けのあるレースの出走表を2秒おきに取り、race_entries の欠けた列と
 *   race_conditions の札・距離の NULL だけを埋め（今ある値と違う列は書かず cursor.differs に数える）、
 *   台帳 backfill_progress（source=racelist）を進める。窓は JST 01:00〜03:00、1夜 1,000 → 3,000。
 * shadow: V0（設計 §5）。どのデータの表にも書かない。抜き取り（a）の後、保存済みの札のあるレースを全部（b）比べて札と距離を数え、
 *   札なしの対照（c）でページが余計な札を出さないかを安定板だけ数える。
 * live の始めに V0 の合否と書く列を突き合わせ、通っていない列（落ちた・合否なし）を書く設定なら1件も取らず off。札・距離は1つでも通らなければ off。
 * 止め方（自分で off にするときも outcome ok で返し cursor を残す。共通ラッパは error のとき cursor を保存しない）:
 *   403（パスのブレーカー）・取り直し（retry）が続けて retryStreakToStop 件・取得の異常の起動が3回続く → ジョブ自身を off（再開はオーナー）。
 *   429・503・ホストのブレーカー → 今夜を止める。
 */
import { BreakerOpenError } from "../scrapeJobs/circuitBreaker.js";
import { createPacer } from "../boatcast/boatcastClient.js";
import * as base from "../boatcast/oritenBackfillPlan.js";
import { parseRaceListPage } from "../raceListParser.js";
import * as plan from "./plan.js";
import * as fields from "./labels.js";
import * as defaultIo from "./io.js";

export const RACELIST_BACKFILL_JOB = "racelist_backfill";
const P = plan.RACELIST_BACKFILL_POLICY;
const V = plan.V0_POLICY;
// ページの作りが変わると全部が retry になる。続けて24件（1日の1会場ほど。目安（根拠なし））で止める
const RETRY_STREAK_TO_STOP = 24;
const prevDay = (d) => new Date(Date.parse(`${d}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

// date は今取っている日（最初の起動は lastDate を読む。日は新しい方から古い方へ）
export const initialCursor = () => ({ date: P.lastDate, order: "desc", retryStreak: 0, stoppedNight: null });

/** 1件取る（throw しない）。ブレーカーは breakerKey（403 ならパスのキー）、通信の失敗は timedOut */
async function fetchOne(env, raceId) {
  await env.pacer.wait();
  try {
    const res = await env.ctx.politeFetch(plan.racelistUrl(raceId));
    const html = res.status === 200 ? await res.text() : null;
    const parsed = html === null ? null : parseRaceListPage(html);
    const page = parsed ? fields.readRaceFields(html, parsed.meta) : null;
    return { status: res.status, entries: parsed?.entries.length ?? null, parsed, page };
  } catch (error) {
    if (error instanceof BreakerOpenError) return { status: null, breakerKey: error.hostKey, error: error.message };
    return { status: null, timedOut: true, error: error?.message ?? String(error) };
  }
}

function result(env, run, extra = {}) {
  const { cursor, win } = env;
  const until = new Date(env.ctx.now().getTime() + 86400000).toISOString();
  const alerts = [];
  if (extra.selfStopped) alerts.push({ key: "self_stopped", text: `出走表の取り直しが自分を off にしました（再開はオーナー）: ${extra.selfStopped}`, until });
  if (cursor.stoppedNight && cursor.stoppedNight === win.nightId) alerts.push({ key: "stopped_night", text: `出走表の取り直しを ${cursor.stoppedNight} の夜は止めました（${cursor.stopReason ?? "429・503・ブレーカー"}）`, until });
  const ramp = cursor.ramp ? { ...cursor.ramp, cap: base.nightlyCapOf(cursor.ramp, P) } : null;
  return { rowsWritten: run?.rowsWritten ?? 0, rowsParsed: run?.done ?? 0, report: { ...(run ?? {}), date: cursor.date, ramp, ...extra, alerts }, cursor };
}

function markStopped(env, night, reason = null) {
  if (night) Object.assign(env.cursor, { stoppedNight: env.win.nightId, stopReason: reason });
  if (env.cursor.ramp) env.cursor.ramp = { ...env.cursor.ramp, stopped: true };
}

async function turnOff(env, run, reason, extra = {}) {
  await env.io.setModeOff(env.ctx.client, RACELIST_BACKFILL_JOB, reason);
  return result(env, run, { ...extra, selfStopped: reason });
}

/** 取得の側の理由の off。段は「止めた夜」になり、cursor.ramp を消さずに再開すると1夜の上限が上がらない */
function selfOff(env, run, reason, extra = {}) {
  markStopped(env, false);
  return turnOff(env, run, `${reason}。再開の前に cursor.ramp だけを消す（残すと1夜の上限が上がらない。cursor.v0 は消さない）`, extra);
}

/** live の始めの V0 の関門で off。取得先の異常ではないので段（cursor.ramp）には触れない */
function v0Off(env, { failed, pending }) {
  const fixes = [
    failed.length && "落ちた列は plan.js の nullColumns に足す",
    pending.length && "合否なしの列は mode を shadow にして V0 を回す（V0 が終わっていれば cursor.v0 を消してから）",
  ].filter(Boolean);
  return turnOff(env, null, `V0 に通っていない列が書く列に入っています（落ちた: ${failed.join("・") || "なし"}、合否なし: ${pending.join("・") || "なし"}）。直し方: ${fixes.join("。")}`);
}

/** 札・距離の V0 の関門で off。落ちた時の書き方は結果を見てから決める（ADR-0101 の追記 2026-12-31） */
function condOff(env, { failed, pending }) {
  return turnOff(env, null, `札・距離の V0 が通っていません（落ちた: ${failed.join("・") || "なし"}、合否なし: ${pending.join("・") || "なし"}）。直し方: 落ちた列は書き方を決めて作りを直す。合否なしは mode を shadow にして V0 を回す（V0 が終わっていれば cursor.v0 を消してから）`);
}

async function finish(env, run, stop, extra = {}) {
  if (stop?.off) return selfOff(env, run, stop.off, extra);
  if (stop?.stop === "stop_night") markStopped(env, true, stop.detail);
  if (stop?.stop !== "error") return result(env, run, { ...extra, stop: stop?.stop ?? null });
  if (base.shouldStopOnError(env.ctx.state?.consecutive_failures, P)) {
    return selfOff(env, run, `取得の異常（5xx・時間切れ）の起動が${P.errorStreakToStop}回続きました: ${stop.detail}`, extra);
  }
  return { outcome: "error", error: `racelist_backfill: ${stop.detail}` };
}

function stopOf(decision, res, raceId) {
  if (decision === "off") return { off: `racelist が拒否されました（${raceId}、${res.breakerKey ?? `HTTP ${res.status}`}）` };
  if (decision === "stop_night" || decision === "error") return { stop: decision, detail: res.error ?? `HTTP ${res.status}（${raceId}）` };
  return null;
}

/** 前の夜に試した数（締めに使う）。前の夜が無い・今夜と同じなら null */
async function triedOnPrevNight(env) {
  const prevId = env.cursor.ramp?.nightId ?? null;
  if (prevId === null || prevId === env.win.nightId) return null;
  const from = base.nightStartOf(prevId, P);
  return env.io.countTriedSince(env.ctx.client, from, new Date(Date.parse(from) + 86400000).toISOString());
}

/** 夜の段を決め、今夜の残りを env.budget に置く（前の夜は台帳の数で締める。段1・段3 と同じ決まり） */
async function openRamp(env) {
  const troubled = (env.ctx.state?.consecutive_failures ?? 0) > 0;
  const ramp = base.nextRamp(env.cursor.ramp, { nightId: env.win.nightId, prevTried: await triedOnPrevNight(env), troubled }, P);
  env.cursor.ramp = ramp;
  const tonight = await env.io.countTriedSince(env.ctx.client, env.win.nightStart);
  env.budget = base.remainingBudget(tonight, base.nightlyCapOf(ramp, P), P);
}

async function preflight(env) {
  const { ctx, cursor, win } = env;
  if (!win.inWindow) return result(env, null, { skipped: "outside_window" });
  if (cursor.stoppedNight === win.nightId) return result(env, null, { skipped: "stopped_tonight" });
  if (ctx.mode !== "live") return cursor.v0?.phase === "done" ? result(env, null, { skipped: "v0_done" }) : null;
  const gate = plan.v0Gate(cursor.v0?.a?.cols);
  if (gate.failed.length || gate.pending.length) return v0Off(env, gate);
  const cond = fields.raceFieldGate(cursor.v0);
  if (cond.failed.length || cond.pending.length) return condOff(env, cond);
  await openRamp(env);
  return env.budget === 0 ? result(env, null, { skipped: "nightly_cap" }) : null;
}

/** 次の1件。retry を先に、尽きたら cursor の日から古い方へ。{item}・{done} */
async function nextItem(env, run) {
  const c = env.cursor;
  for (;;) {
    if (run.queue.length) return { item: run.queue.shift() };
    if (!run.inRetries) c.date = prevDay(c.date);
    run.inRetries = false;
    if (c.date < P.firstDate) return { done: true };
    run.queue = (await env.io.listTargets(env.ctx.client, c.date)).targets;
  }
}

/** 書く行と札・距離を決める。今ある値と違う列は cursor.differs に数える（取り直しの回は数え直さない） */
async function planFill(env, { raceId, prev }, { parsed, page }) {
  const existing = await env.io.listExisting(env.ctx.client, raceId);
  const fill = plan.buildFixedFillRows(existing, parsed.entries);
  const cond = fields.conditionFill(await env.io.listStoredCondition(env.ctx.client, raceId), page);
  for (const col of prev ? [] : [...plan.differingColumns(existing, parsed.entries), ...cond.differs]) {
    env.cursor.differs = { ...env.cursor.differs, [col]: (env.cursor.differs?.[col] ?? 0) + 1 };
  }
  return { fill, cond };
}

/** 艇の欠けが埋まる時だけ書く（艇が合わないページの札・距離は書かない）。取り直しにする理由を返す（済みなら null） */
async function writeRace(env, run, raceId, { fill, cond }) {
  if (plan.fillDecision(fill) !== "done") return fill.unmatched.length ? `艇が合わない: ${fill.unmatched.join(",")}` : "欠けがページからも埋まらない";
  if (fill.rows.length > 0) run.rowsWritten += await env.io.writeFill(env.ctx.client, fill.rows);
  if (Object.keys(cond.values).length > 0) run.rowsWritten += await env.io.fillCondition(env.ctx.client, raceId, cond.values);
  return cond.missing.length ? `ページから読めない: ${cond.missing.join("・")}` : null;
}

async function handleOne(env, run, item) {
  const { raceId, prev } = item;
  const res = await fetchOne(env, raceId);
  run.tried += 1;
  const decision = plan.classifyResponse(res);
  const stop = stopOf(decision, res, raceId);
  if (stop) return stop;
  const error = decision === "parsed" ? await writeRace(env, run, raceId, await planFill(env, item, res)) : `${res.entries}艇しか読めない`;
  const outcome = error === null ? "done" : "retry";
  const row = plan.nextProgressRow(prev, { raceId, decision: outcome, httpStatus: res.status, error, nowIso: env.ctx.now().toISOString() });
  await env.io.upsertProgress(env.ctx.client, row);
  run[row.status] += 1;
  env.cursor.retryStreak = outcome === "done" ? 0 : (env.cursor.retryStreak ?? 0) + 1;
  return env.cursor.retryStreak >= RETRY_STREAK_TO_STOP ? { off: `取り直し（retry）が${RETRY_STREAK_TO_STOP}件続きました（${raceId}、${error}）` } : null;
}

async function drain(env, run) {
  while (run.tried < env.budget && !env.late()) {
    const next = await nextItem(env, run);
    if (next.done) return null;
    const stop = await handleOne(env, run, next.item);
    if (stop) return stop;
  }
  return null;
}

/** (b) 保存済みの札のあるレースのうち、(a) でまだ比べていない次の1件。尽きたら null */
async function nextLabeledRace(env, run, v0) {
  const { from, to } = fields.LABEL_V0_POLICY;
  run.labeled ??= await env.io.listLabeledRaceIds(env.ctx.client, from, to, fields.LABEL_COLUMNS);
  while (v0.k < run.labeled.length) {
    const raceId = run.labeled[v0.k++];
    if (!v0.seen.includes(raceId)) return raceId;
  }
  return null;
}

/** (c) 札なしの対照の次の1件。尽きたら null */
async function nextControlRace(env, run, v0) {
  if (!run.controls) {
    const rows = [];
    for (const [from, to] of fields.CONTROL_RANGES) rows.push(...(await env.io.listLabelRows(env.ctx.client, from, to)));
    run.controls = fields.controlRaceIds(rows);
  }
  return v0.c < run.controls.length ? run.controls[v0.c++] : null;
}

/** (b) が尽きたら (c) へ */
async function nextAfterSample(env, run, v0) {
  if (v0.phase !== "c") {
    v0.phase = "b";
    const raceId = await nextLabeledRace(env, run, v0);
    if (raceId) return raceId;
    v0.phase = "c";
  }
  return nextControlRace(env, run, v0);
}

async function nextV0Race(env, run, v0) {
  const days = plan.v0Days();
  for (;;) {
    if (v0.i >= days.length) return nextAfterSample(env, run, v0);
    const { date, k } = days[v0.i];
    if (run.day !== date) Object.assign(run, { day: date, ids: plan.pickSpread(await env.io.listStoredRaceIds(env.ctx.client, date), k) });
    if (v0.j < run.ids.length) return run.ids[v0.j++];
    Object.assign(v0, { i: v0.i + 1, j: 0 });
  }
}

/** V0 の1レース分を数える。(a) は艇の4列と札・距離、(b) は札・距離だけ（艇の列の抜き取りを偏らせない）、(c) は安定板だけ */
async function tallyRace(env, v0, raceId, res) {
  const { client } = env.ctx;
  if (v0.phase === "a") v0.a = plan.tallyV0(v0.a, raceId, await env.io.listStoredRows(client, raceId), res.parsed.entries);
  const stored = await env.io.listStoredCondition(client, raceId);
  if (v0.phase === "c") {
    v0.labels = fields.tallyControl(v0.labels, raceId, stored, res.page);
    return;
  }
  if (v0.phase === "a" && fields.LABEL_COLUMNS.some((c) => stored?.race_labels?.includes(c))) v0.seen.push(raceId);
  v0.labels = fields.tallyRaceFields(v0.labels, raceId, stored, res.page);
}

/** shadow: V0（設計 §5）。数は cursor.v0.night で数え、1夜の上限を掛ける */
async function shadowV0(env) {
  const v0 = { phase: "a", i: 0, j: 0, k: 0, c: 0, a: {}, labels: {}, seen: [], badPages: 0, ...(env.cursor.v0 ?? {}) };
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
    run.tried += 1;
    v0.night.n += 1;
    const decision = plan.classifyResponse(res);
    stop = stopOf(decision, res, raceId);
    if (stop || decision === "retry") {
      v0.badPages += stop ? 0 : 1;
      continue;
    }
    await tallyRace(env, v0, raceId, res);
  }
  const verdicts = { ...plan.v0FillVerdicts(v0.a.cols), ...fields.raceFieldReport(v0.labels) };
  return finish(env, run, stop, { v0: { phase: v0.phase, verdicts, a: v0.a, labels: v0.labels, badPages: v0.badPages } });
}

/**
 * @param {{mode: string, now: () => Date, politeFetch: Function, client: object, state: {cursor?: object, consecutive_failures?: number}|null, shouldStop: () => boolean}} ctx
 * @param {{io?: object, pacer?: {wait: () => Promise<void>}}} [deps] 試験で差し替える
 */
export async function runRacelistBackfill(ctx, deps = {}) {
  const startedMs = ctx.now().getTime();
  const env = {
    ctx,
    io: deps.io ?? defaultIo,
    cursor: { ...initialCursor(), ...(ctx.state?.cursor ?? {}) },
    win: plan.sameDayWindow(ctx.now()),
    late: () => ctx.shouldStop() || base.pastRunDeadline(startedMs, ctx.now().getTime(), P),
  };
  const gate = await preflight(env);
  if (gate) return gate;
  env.pacer = deps.pacer ?? createPacer({ minIntervalMs: plan.intervalOf(ctx.mode === "live" ? env.cursor.ramp : null) });
  if (ctx.mode !== "live") return shadowV0(env);
  const run = { tried: 0, done: 0, retry: 0, failed: 0, rowsWritten: 0, inRetries: true };
  run.queue = (await env.io.listRetries(ctx.client, env.win.nightStart, env.budget)).map((r) => ({ ...r, retry: true }));
  const stop = await drain(env, run);
  delete run.queue;
  return finish(env, run, stop, { differs: env.cursor.differs ?? {} });
}
