/**
 * コメント順位（AI）の原文の取得（comment_rank_raw）の共通ラッパ向けハンドラー。api/cron/comment-rank-raw.js が呼ぶ。
 *
 * 対象日 D（05:40 指定）の朝に、徳山・三国の出走表のページから選手コメントの文だけを取り、原文の表へ版で積む。
 *   - 徳山: D−1 のページ（評価の時点の規則。D の races に徳山があり、D−1 の races にも徳山があるときだけ。D−1 の R を取る）
 *   - 三国: D のページ（日付つきの履歴。D の races の R を取る）
 *   - races_init が live でまだ D を済ませていなければ待ち（incomplete）。最後の起動（finalRunAfterJst 以後）でも待ちなら error
 *   - D の races が全場で0件は error（朝の初期化の失敗の疑い）
 * 書き込みは live だけ。既存の版を読み、{挿入, 戻り} を決めて書く（commentRankRaw.js）。shadow は取得・解析だけ。
 * 設計: docs/design/comment-ashi-rank/daily-llm-rank.md §3 段1、db-draft.md の段1。取得の規則: ADR-0101・ADR-0067 の追記（2026-12-13）
 */
import { buildRawRows, planRawWrites } from "./commentRankRaw.js";
import { addDaysToDateString } from "./dateUtils.js";
import { isFinalRound } from "./eveDeadlinesJob.js";
import { getRaceSchedule } from "./raceSchedule.js";
import { SCRAPE_JOBS } from "./scrapeJobs/registry.js";
import { runVenueDailyJob } from "./scrapeJobs/venueDailyJob.js";
import { reasonFromError } from "./scrapeJobs/venueJobSupport.js";
import { findDriftAlerts } from "./venueMotorStats/driftHealth.js";
import { createHtmlFetcher } from "./venueEntryCourseStats/scrape.js";
import { parseMikuniGroupSyussou, parseTokuyamaSyussou } from "./venueYosouPageParser.js";

export const COMMENT_RANK_RAW_TABLE = "comment_rank_raw_comments";
const SAME_VENUE_DELAY_MS = 1000; // 同じ場のページの間（目安（根拠なし）。過去分の一回きりの取得は4秒、定時は1日最大24件）

const ymd = (d) => d.replaceAll("-", "");
export const COMMENT_RANK_SITES = Object.freeze([
  { venueCode: 18, name: "徳山", pageOffsetDays: -1, parse: parseTokuyamaSyussou,
    url: (d, r) => `https://www.boatrace-tokuyama.jp/modules/yosou/syussou.php?day=${ymd(d)}&race=${r}&if=1` },
  { venueCode: 10, name: "三国", pageOffsetDays: 0, parse: parseMikuniGroupSyussou,
    url: (d, r) => `https://www.boatrace-mikuni.jp/modules/yosou/group-syussou.php?day=${ymd(d)}&race=${r}&if=1` },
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

/** races_init が live で、まだ D を済ませていないか */
async function waitingForRacesInit(client, date) {
  const { data, error } = await client.from("scrape_job_state").select("mode, last_target_date").eq("job", "races_init").maybeSingle();
  if (error) throw new Error(`コメント順位の原文: races_init の状態の取得に失敗: ${error.message}`);
  return data?.mode === "live" && data.last_target_date !== date;
}

/** 書き込み: 鍵の既存の版を読み、挿入と戻りを書く。書いた件数を返す */
export async function writeRawRows(client, rows) {
  const existing = [];
  for (const v of [...new Set(rows.map((r) => r.venue_code))]) {
    const mine = rows.filter((r) => r.venue_code === v);
    const { data, error } = await client
      .from(COMMENT_RANK_RAW_TABLE)
      .select("venue_code, racer_id, comment_date, text_sha256, became_latest_at")
      .eq("venue_code", v)
      .in("comment_date", [...new Set(mine.map((r) => r.comment_date))])
      .in("racer_id", [...new Set(mine.map((r) => r.racer_id))])
      .order("racer_id").order("comment_date").order("text_sha256")
      .range(0, 9999); // 1場1日の鍵は最大約300、版はその数倍（1000行の既定で黙って切らない）
    if (error) throw new Error(`コメント順位の原文: 既存の版の読みに失敗（全行を書かない）: ${error.message}`);
    existing.push(...data);
  }
  const { inserts, returns } = planRawWrites(existing, rows);
  if (inserts.length) {
    const { error } = await client.from(COMMENT_RANK_RAW_TABLE).upsert(inserts, { onConflict: "venue_code,racer_id,comment_date,text_sha256", ignoreDuplicates: true });
    if (error) throw new Error(`コメント順位の原文: 挿入に失敗: ${error.message}`);
  }
  for (const k of returns) {
    const { error } = await client.from(COMMENT_RANK_RAW_TABLE).update({ became_latest_at: new Date().toISOString() }).match(k);
    if (error) throw new Error(`コメント順位の原文: 戻りの更新に失敗: ${error.message}`);
  }
  return inserts.length + returns.length;
}

/** 1場のページを逐次に取り、行にする */
async function scrapeSite(site, { fetchHtml, sleep, shouldStop }) {
  const pages = [];
  for (const [i, race] of site.races.entries()) {
    if (shouldStop()) return { rows: [], reason: null, stoppedEarly: true };
    const url = site.url(site.pageDate, race);
    try {
      pages.push({ race, url, parsed: site.parse(await fetchHtml(url)) });
    } catch (error) {
      return { rows: [], reason: reasonFromError(error) };
    }
    if (i < site.races.length - 1) await sleep(SAME_VENUE_DELAY_MS);
  }
  const { rows, anomalies } = buildRawRows({ venueCode: site.venueCode, pageDate: site.pageDate, pages });
  if (anomalies.length) return { rows: [], reason: "unrecognized" }; // 構造の変化の疑い（health が日を数え、続けば知らせる）
  return { rows, reason: rows.length ? null : "no_data_rows" };
}

/**
 * @param {Object} ctx 共通ラッパの文脈
 * @param {Object} [deps] 試験用の差し替え
 */
export async function runCommentRankRawJob(
  ctx,
  {
    getSchedule = getRaceSchedule,
    fetchHtml = createHtmlFetcher(ctx.politeFetch),
    write = writeRawRows,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    finalRunAfterJst = SCRAPE_JOBS.comment_rank_raw.finalRunAfterJst,
  } = {},
) {
  const date = ctx.targetDate;
  if (!date) throw new Error("対象日を解決できません（ctx.targetDate がありません）");
  const final = isFinalRound(ctx.now(), date, finalRunAfterJst);
  if (await waitingForRacesInit(ctx.client, date)) {
    if (final) return { outcome: "error", error: `races_init が ${date} を最後の起動までに済ませていない`, report: { date, mode: ctx.mode, waiting: "races_init" } };
    return { rowsWritten: 0, incomplete: true, report: { ...(ctx.state?.last_report ?? {}), date, mode: ctx.mode, waiting: "races_init" }, body: { waiting: "races_init" } };
  }
  const scheduleD = await getSchedule(date, { throwOnError: true, client: ctx.client });
  if (scheduleD.length === 0) return { outcome: "error", error: `対象日${date}の races が0件（朝の初期化の失敗の疑い）`, report: { date, mode: ctx.mode, skipped: "no_schedule" } };
  const schedulePrev = await getSchedule(addDaysToDateString(date, -1), { throwOnError: true, client: ctx.client });
  const sites = planSites(date, scheduleD, schedulePrev);
  return runVenueDailyJob(ctx, {
    venues: sites,
    scrapeVenue: (site) => scrapeSite(site, { fetchHtml, sleep, shouldStop: ctx.shouldStop }),
    writeRows: (rows) => write(ctx.client, rows),
    findDriftAlerts,
    nameByCode: Object.fromEntries(COMMENT_RANK_SITES.map((s) => [String(s.venueCode), s.name])),
    concurrency: 2,
    reportExtra: { sites: sites.map((s) => ({ venueCode: s.venueCode, pageDate: s.pageDate, races: s.races.length })) },
  });
}
