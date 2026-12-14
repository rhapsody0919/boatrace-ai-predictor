/**
 * コメント順位（AI）の原文の取得（comment_rank_raw）の共通ラッパ向けハンドラー。api/cron/comment-rank-raw.js が呼ぶ。
 *
 * 対象日 D（05:30 指定、cron は 05:40・06:10・06:40）に、徳山・三国の出走表のページから選手コメントの文だけを取り、原文の表へ版で積む。
 *   - 徳山: D−1 のページ（評価の時点の規則。D の races に徳山があり、D−1 の races にも徳山があるときだけ。D−1 の R を取る）
 *   - 三国: D のページ（日付つきの履歴。D の races の R を取る）
 *   - races_init が live でまだ D を済ませていなければ待ち（incomplete）。最後の起動（06:35 以後）でも待ち・取り残しがあれば error
 *   - D の races が全場で0件は error（朝の初期化の失敗の疑い）
 *   - 場のページのパスが 403（politeFetch がパスのブレーカーを開く）なら、ジョブ自身を off にする（再開はオーナー）。2場は同じ CMS の
 *     恐れがあるので両場とも止める（ADR-0101 の追記 2026-12-09（2）、ADR-0067 の追記 2026-12-13）
 *   - 2場は並べず1場ずつ、同じ場のページの間は1秒（目安（根拠なし））
 * 書き込みは live だけ（commentRankRawWriter.js）。shadow は取得・解析だけ。
 * 設計: docs/design/comment-ashi-rank/daily-llm-rank.md §3 段1、db-draft.md の段1
 */
import { buildRawRows } from "./commentRankRaw.js";
import { writeRawRows } from "./commentRankRawWriter.js";
import { addDaysToDateString } from "./dateUtils.js";
import { isFinalRound } from "./eveDeadlinesJob.js";
import { getRaceSchedule } from "./raceSchedule.js";
import { setModeOff } from "./boatcast/oritenBackfillIo.js";
import { BreakerOpenError } from "./scrapeJobs/circuitBreaker.js";
import { pathKeyOf } from "./scrapeJobs/politeFetch.js";
import { SCRAPE_JOBS } from "./scrapeJobs/registry.js";
import { runVenueDailyJob } from "./scrapeJobs/venueDailyJob.js";
import { previouslySettledVenues, reasonFromError } from "./scrapeJobs/venueJobSupport.js";
import { createHtmlFetcher } from "./venueEntryCourseStats/scrape.js";
import { parseMikuniGroupSyussou, parseTokuyamaSyussou } from "./venueYosouPageParser.js";

const JOB = "comment_rank_raw";
const SAME_VENUE_DELAY_MS = 1000;
const ymd = (d) => d.replaceAll("-", "");
const [TOKUYAMA_PATH, MIKUNI_PATH] = SCRAPE_JOBS[JOB].breakerUrls;

export const COMMENT_RANK_SITES = Object.freeze([
  { venueCode: 18, name: "徳山", pageOffsetDays: -1, parse: parseTokuyamaSyussou, blockKey: pathKeyOf(TOKUYAMA_PATH),
    url: (d, r) => `${TOKUYAMA_PATH}?day=${ymd(d)}&race=${r}&if=1` },
  { venueCode: 10, name: "三国", pageOffsetDays: 0, parse: parseMikuniGroupSyussou, blockKey: pathKeyOf(MIKUNI_PATH),
    url: (d, r) => `${MIKUNI_PATH}?day=${ymd(d)}&race=${r}&if=1` },
]);

/** D と D−1 の races から、取る場とページの日・R を決める（純関数） */
export function planSites(date, scheduleD, schedulePrev) {
  const racesOf = (schedule, v) => [...new Set(schedule.filter((r) => r.venue_code === v).map((r) => r.race_no))].sort((a, b) => a - b);
  return COMMENT_RANK_SITES.flatMap((site) => {
    if (racesOf(scheduleD, site.venueCode).length === 0) return [];
    const pageDate = addDaysToDateString(date, site.pageOffsetDays);
    const races = racesOf(site.pageOffsetDays === 0 ? scheduleD : schedulePrev, site.venueCode);
    return races.length ? [{ ...site, pageDate, races }] : []; // 徳山の節の初日は D−1 の版が無い（対象外、失敗にしない）
  });
}

/** 構造の変化の疑いを知らせる（unrecognized は1日目、開催のある場の no_data_rows は2日続いたら。日数は目安（根拠なし）） */
export function findCommentRankDriftAlerts(health) {
  return Object.entries(health)
    .filter(([, h]) => (h.lastReason === "unrecognized" && h.consecutiveFailDays >= 1) || (h.lastReason === "no_data_rows" && h.consecutiveFailDays >= 2))
    .map(([venueCode, h]) => ({ venueCode, consecutiveFailDays: h.consecutiveFailDays, lastReason: h.lastReason }));
}

/** races_init が live で、まだ D を済ませていないか */
async function waitingForRacesInit(client, date) {
  const { data, error } = await client.from("scrape_job_state").select("mode, last_target_date").eq("job", "races_init").maybeSingle();
  if (error) throw new Error(`コメント順位の原文: races_init の状態の取得に失敗: ${error.message}`);
  return data?.mode === "live" && data.last_target_date !== date;
}

class SiteBlockedError extends Error {}

/** 1場のページを逐次に取り、行にする。パスの 403 は SiteBlockedError、ほかの取得の失敗は reason */
async function scrapeSite(site, { fetchHtml, sleep, shouldStop }) {
  const pages = [];
  for (const [i, race] of site.races.entries()) {
    if (shouldStop()) return { rows: [], reason: null, stoppedEarly: true };
    const url = site.url(site.pageDate, race);
    try {
      pages.push({ race, url, parsed: site.parse(await fetchHtml(url)) });
    } catch (error) {
      if (error instanceof BreakerOpenError && error.hostKey === site.blockKey) throw new SiteBlockedError(`${site.name}のページが拒否（403）: ${url}`);
      return { rows: [], reason: reasonFromError(error) };
    }
    if (i < site.races.length - 1) await sleep(SAME_VENUE_DELAY_MS);
  }
  const { rows, anomalies, conflicts } = buildRawRows({ venueCode: site.venueCode, pageDate: site.pageDate, pages });
  if (anomalies.length) return { rows, reason: "unrecognized", conflicts };
  if (rows.length === 0) return { rows, reason: "no_data_rows", conflicts };
  // 開催の R のページの一部が空: 書けた分は書き、済みにせず補足の起動で取り直す
  const okPages = pages.filter((p) => p.parsed.status === "ok").length;
  if (okPages < site.races.length) return { rows, reason: null, stoppedEarly: true, conflicts };
  return { rows, reason: null, conflicts };
}

const DEFAULT_DEPS = Object.freeze({
  getSchedule: getRaceSchedule,
  write: writeRawRows,
  stop: setModeOff,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  finalRunAfterJst: SCRAPE_JOBS[JOB].finalRunAfterJst,
});

/** 早く返すときの report: 日付を照らした settledVenues と health だけを引き継ぐ（前日の済み・知らせを持ち越さない。motorPretestJob の carry） */
function carrier(ctx) {
  const prev = ctx.state?.last_report ?? null;
  return (extra) => ({
    date: ctx.targetDate, mode: ctx.mode, health: structuredClone(prev?.health ?? {}),
    settledVenues: [...previouslySettledVenues(prev, ctx.targetDate, ctx.mode)], alerts: [], ...extra,
  });
}

/** 取る前の判定: races_init の待ち・races が0件なら早く返す物、そうでなければ取る場 */
async function resolveSites(ctx, { getSchedule, final, carry }) {
  const date = ctx.targetDate;
  const fail = (error, extra) => ({ early: { outcome: "error", error, report: carry(extra) } });
  if (await waitingForRacesInit(ctx.client, date)) {
    if (final) return fail(`races_init が ${date} を最後の起動までに済ませていない`, { waiting: "races_init" });
    return { early: { rowsWritten: 0, incomplete: true, report: carry({ waiting: "races_init" }), body: { waiting: "races_init" } } };
  }
  const scheduleD = await getSchedule(date, { throwOnError: true, client: ctx.client });
  if (scheduleD.length === 0) return fail(`対象日${date}の races が0件（朝の初期化の失敗の疑い）`, { skipped: "no_schedule" });
  const schedulePrev = await getSchedule(addDaysToDateString(date, -1), { throwOnError: true, client: ctx.client });
  return { sites: planSites(date, scheduleD, schedulePrev) };
}

/** ページの 403 でジョブ自身を off にする。失敗の形で返すと共通ラッパは report を残さないので、成功の形で selfStopped と知らせを残す（監視は off でも selfStopped を読む。oritenBackfillJob と同じ） */
async function selfStop(ctx, stop, carry, why) {
  await stop(ctx.client, JOB, why);
  const until = new Date(ctx.now().getTime() + 3 * 24 * 3600000).toISOString();
  const alerts = [{ key: "self_stopped", text: `コメント順位の原文の取得が自分を off にしました（両場、再開はオーナー）: ${why}`, until }];
  return { rowsWritten: 0, report: carry({ selfStopped: why, alerts }), body: { selfStopped: why } };
}

/**
 * @param {Object} ctx 共通ラッパの文脈
 * @param {Object} [overrides] 試験用の差し替え（getSchedule・fetchHtml・write・stop・sleep・finalRunAfterJst）
 */
export async function runCommentRankRawJob(ctx, overrides = {}) {
  const deps = { ...DEFAULT_DEPS, fetchHtml: createHtmlFetcher(ctx.politeFetch), ...overrides };
  const date = ctx.targetDate;
  if (!date) throw new Error("対象日を解決できません（ctx.targetDate がありません）");
  const final = isFinalRound(ctx.now(), date, deps.finalRunAfterJst);
  const carry = carrier(ctx);
  const { early, sites } = await resolveSites(ctx, { getSchedule: deps.getSchedule, final, carry });
  if (early) return early;

  const conflicts = {};
  let result;
  try {
    result = await runVenueDailyJob(ctx, {
      venues: sites,
      scrapeVenue: async (site) => {
        const r = await scrapeSite(site, { fetchHtml: deps.fetchHtml, sleep: deps.sleep, shouldStop: ctx.shouldStop });
        conflicts[site.venueCode] = r.conflicts ?? 0;
        return r;
      },
      writeRows: async (rows) => {
        const { inserted, returned } = await deps.write(ctx.client, rows);
        return inserted + returned;
      },
      findDriftAlerts: findCommentRankDriftAlerts,
      nameByCode: Object.fromEntries(COMMENT_RANK_SITES.map((s) => [String(s.venueCode), s.name])),
      concurrency: 1,
      reportExtra: { sites: sites.map((s) => ({ venueCode: s.venueCode, pageDate: s.pageDate, races: s.races.length })), conflicts },
    });
  } catch (error) {
    if (error instanceof SiteBlockedError) return selfStop(ctx, deps.stop, carry, error.message);
    throw error;
  }
  if (final && result.incomplete) {
    return { ...result, outcome: "error", error: `最後の起動でも取り残しがある（${date}）: ${JSON.stringify(result.body)}` };
  }
  return result;
}
