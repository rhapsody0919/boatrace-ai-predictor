/**
 * オリジナル展示（bc_oriten）の過去分の取り込み（段1）のジョブ。api/cron/boatcast-oriten-backfill.js が共通ラッパの run で呼ぶ。
 * 設計: docs/design/past-data-backfill/oriten-backfill.md。判断は oritenBackfillPlan.js、DB は oritenBackfillIo.js。
 *
 * live: 古い日（2024-03-11）から、1レース1ファイルを2.2秒おきに取り、kb の期間は kb_archive_extra、2025-12-03 以降は
 *   今の定時と同じ本体の表（processOritenRace）へ書き、台帳 backfill_progress を進める。
 * shadow: V0（次の PR）。今は何も取らない。
 * 止め方: カナリア2つ（起動の始めと50件ごと）・1日まるごと空が2日・5xx 等の起動が3回続く → ジョブ自身を off。
 *   429・503・開いたブレーカー → 今夜を止める（cursor.stoppedNight）。
 */
import { BreakerOpenError } from "../scrapeJobs/circuitBreaker.js";
import { KB_LAST_DATE } from "../kbArchiveBoundary.js";
import { buildOritenUrl, checkCanary, fetchBoatcast, sharedPacer } from "./boatcastClient.js";
import { processOritenRace } from "./oritenJob.js";
import { parseOritenText } from "./oritenParser.js";
import * as plan from "./oritenBackfillPlan.js";
import * as defaultIo from "./oritenBackfillIo.js";

export const ORITEN_BACKFILL_JOB = "boatcast_oriten_backfill";
const P = plan.ORITEN_BACKFILL_POLICY;

const addDay = (date) => new Date(Date.parse(`${date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
const jstYesterday = (now) => new Date(now.getTime() + 9 * 3600000 - 86400000).toISOString().slice(0, 10);

export function initialCursor() {
  return { date: P.oldestDate, targets: 0, ok: 0, emptyDays: 0, errorStreak: 0, stoppedNight: null, oldestProbe: null };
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

/** カナリア2つ（bc_mst と、過去の日付で 200 を確かめた bc_oriten）。異常の理由か null */
async function canaryProblem(deps, canary) {
  const mst = await canary(deps);
  if (!mst.ok) return mst.detail;
  const oriten = await fetchOne(buildOritenUrl(P.canaryOritenRaceId), deps);
  if (oriten.breakerOpen) return null; // 開いたブレーカーは異常ではなく、呼び出し側が今夜を止める
  if (oriten.status !== 200 || oriten.parsed?.status !== "measured") {
    return `カナリア bc_oriten（${P.canaryOritenRaceId}）が HTTP ${oriten.status} でした`;
  }
  return null;
}

/** 200 のレースを書く。書いた行の数 */
async function writeRace({ raceId, res, client, io, nowIso }) {
  if (raceId.slice(0, 10) <= KB_LAST_DATE) {
    return io.writeKbExtra(client, plan.buildKbExtraRows(res.parsed, { raceId, fetchedAt: nowIso, kbLastDate: KB_LAST_DATE }));
  }
  const out = await processOritenRace({ raceId, race: { race_id: raceId }, mode: "live", fetchText: async () => res, client });
  if (out.outcome !== "ok") throw new Error(`本体の表への書き込みに失敗しました（${raceId}）: ${out.error ?? out.outcome}`);
  return out.rowsWritten ?? 0;
}

/**
 * @param {{mode: string, now: () => Date, politeFetch: Function, client: object, state: {cursor?: object}|null, shouldStop: () => boolean}} ctx
 */
export async function runOritenBackfill(ctx, { io = defaultIo, pacer = sharedPacer, canary = checkCanary } = {}) {
  const now = ctx.now();
  const cursor = { ...initialCursor(), ...(ctx.state?.cursor ?? {}) };
  const win = plan.nightWindow(now);
  const idle = (reason) => ({ rowsWritten: 0, report: { skipped: reason }, cursor });
  if (!win.inWindow) return idle("outside_window");
  if (cursor.stoppedNight === win.nightId) return idle("stopped_tonight");
  if (ctx.mode !== "live") return idle("shadow_v0_not_implemented");
  const budget = plan.remainingBudget(await io.countTriedSince(ctx.client, win.nightStart));
  if (budget === 0) return idle("nightly_cap");

  const deps = { fetchImpl: ctx.politeFetch, pacer };
  const offWith = async (reason) => {
    await io.setModeOff(ctx.client, ORITEN_BACKFILL_JOB, reason);
    return { outcome: "error", error: `self_off: ${reason}` };
  };
  let problem;
  try {
    problem = await canaryProblem(deps, canary);
  } catch (error) {
    if (!(error instanceof BreakerOpenError)) throw error;
    cursor.stoppedNight = win.nightId; // 開いたブレーカー（429・503）は今夜を止める
    return idle("breaker_open");
  }
  if (problem) return offWith(problem);
  if (cursor.oldestProbe?.nightId !== win.nightId) {
    const probe = await fetchOne(buildOritenUrl(P.oldestProbeRaceId), deps);
    cursor.oldestProbe = { nightId: win.nightId, status: probe.status };
  }

  const counts = { tried: 0, done: 0, retry: 0, failed: 0, rowsWritten: 0 };
  const lastDate = jstYesterday(now);
  let queue = await io.listRetries(ctx.client, win.nightStart, budget);
  let inRetries = true;
  let stop = null;
  while (counts.tried < budget && !ctx.shouldStop() && !stop) {
    if (queue.length === 0) {
      if (!inRetries) {
        const day = plan.closeDay(cursor.emptyDays, cursor);
        if (day.stop) return offWith(`${cursor.date} までの${day.emptyDays}日、対象のファイルが1件も取れませんでした`);
        Object.assign(cursor, { emptyDays: day.emptyDays, date: addDay(cursor.date), targets: 0, ok: 0 });
      }
      inRetries = false;
      if (cursor.date > lastDate) break;
      queue = await io.listTargets(ctx.client, cursor.date);
      continue;
    }
    const { raceId, prev } = queue.shift();
    if (counts.tried > 0 && counts.tried % P.canaryEvery === 0) {
      const p = await canaryProblem(deps, canary).catch((e) => (e instanceof BreakerOpenError ? null : Promise.reject(e)));
      if (p) return offWith(p);
    }
    const res = await fetchOne(buildOritenUrl(raceId), deps);
    counts.tried += 1;
    const decision = plan.classifyResponse({ ...res, parsedStatus: res.parsed?.status ?? null });
    if (decision === "stop_night" || decision === "error") {
      stop = decision;
      break;
    }
    const nowIso = ctx.now().toISOString();
    if (decision === "done") counts.rowsWritten += await writeRace({ raceId, res, client: ctx.client, io, nowIso });
    const row = plan.nextProgressRow(prev, { raceId, decision, httpStatus: res.status, nowIso });
    await io.upsertProgress(ctx.client, row);
    counts[row.status] += 1;
    if (!inRetries) Object.assign(cursor, { targets: cursor.targets + 1, ok: cursor.ok + (decision === "done" ? 1 : 0) });
    if (decision === "stop_run") stop = "error";
  }

  if (stop === "stop_night") cursor.stoppedNight = win.nightId;
  const streak = plan.nextErrorStreak(cursor.errorStreak, stop === "error");
  cursor.errorStreak = streak.errorStreak;
  if (streak.stop) return offWith(`取得の異常（5xx・時間切れ・形の違う本文）の起動が${streak.errorStreak}回続きました`);
  return { rowsWritten: counts.rowsWritten, rowsParsed: counts.done, report: { ...counts, stop, date: cursor.date, oldestProbe: cursor.oldestProbe }, cursor };
}
