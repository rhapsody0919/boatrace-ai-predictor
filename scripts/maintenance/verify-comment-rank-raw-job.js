// コメント順位（AI）の原文の取得（scripts/lib/commentRankRawJob.js）が、徳山は D−1・三国は D のページを開催の R だけ取り、races_init を待ち、前日の済みを持ち越さず、403 で自分を off にし、取り残しを最後に error にすることを守る。
// 取得先・DB に接続しない（fetch・races・DB・書き手を差し替える）。文は架空。設計 docs/design/comment-ashi-rank/daily-llm-rank.md §3 段1。
import { test } from "node:test";
import assert from "node:assert/strict";
import { findCommentRankDriftAlerts, planSites, runCommentRankRawJob } from "../lib/commentRankRawJob.js";
import { BreakerOpenError } from "../lib/scrapeJobs/circuitBreaker.js";
import cron, { config } from "../../api/cron/comment-rank-raw.js";

const D = "2026-12-14";
const sched = (venue, n) => Array.from({ length: n }, (_, i) => ({ venue_code: venue, race_no: i + 1 }));
const toban = (b, id) => `<li class='com-toban'>A1/${id + b}</li>`;
const tokuyamaHtml = (text) =>
  `<table>${[1, 2, 3, 4, 5, 6].map((b) => `<tr class='odd'> <td class='col1 icon_mark ' rowspan='3'></td> <td class='col2 waku tei_color${b}' rowspan='3'>${b}</td> <td class='col3' rowspan='3'><ul>${toban(b, 4000)}</ul></td> <td class='col8' rowspan='3'><a data-url='?motor_no=1${b}'>1${b}</a></td> <td class='col10 comment' rowspan='3'>${text}${b}</td> <td class='col11'>出足：</td> </tr> <tr class='odd'> <td class='col11-2'>伸足：</td> </tr> <tr class='odd'> <td class='col11-3'>回足：</td> </tr>`).join("")}</table>`;
const mikuniHtml = () =>
  [1, 2, 3, 4, 5, 6].map((b) => `<tbody> <tr> <td class='col1 icon_mark ' rowspan='2'></td> <td class='col2 waku tei_color${b}' rowspan='2'>${b}</td> <td class='col3' rowspan='2'><ul>${toban(b, 3000)}</ul></td> <td class='col10' rowspan='2'>架空${b}<div class='comment_history'> <table> <tbody> <tr> <th class='col1'>2026/12/13</th> <td class='col2' ><p>架空${b}</p></td> </tr> </tbody> </table> </div> </td> </tr> </tbody>`).join("");

const client = (racesInit = { mode: "live", last_target_date: D }) => ({
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: racesInit, error: null }) }) }) }),
});
const ctxOf = ({ mode = "shadow", at = "2026-12-14T05:40:00+09:00", state = null, racesInit } = {}) => ({
  targetDate: D, mode, state, client: client(racesInit), now: () => new Date(at), shouldStop: () => false, politeFetch: fetch,
});
const base = { sleep: async () => {}, stop: async () => { throw new Error("off にしない"); }, write: async () => { throw new Error("書かない"); } };
const bothDays = (n18, n10) => async (date) => (date === D ? [...sched(18, n18), ...sched(10, n10)] : sched(18, n18));
const pages = (url) => (url.includes("tokuyama") ? tokuyamaHtml("架空") : mikuniHtml());

test("最後の起動は 06:35 以後（cron 06:40 で error、06:10 はまだ待つ）、maxDuration は 300", async () => {
  const waiting = { mode: "live", last_target_date: "2026-12-13" };
  const deps = { ...base, getSchedule: async () => { throw new Error("呼ばない"); } };
  const at = async (t) => runCommentRankRawJob(ctxOf({ at: `2026-12-14T${t}:00+09:00`, racesInit: waiting }), deps);
  assert.equal((await at("06:10")).incomplete, true);
  assert.equal((await at("06:34")).incomplete, true);
  assert.equal((await at("06:36")).outcome, "error");
  assert.equal(config.maxDuration, 300);
  assert.equal(typeof cron, "function");
});

test("取る場: 徳山は D−1 のページを D−1 の R だけ、三国は D のページ。徳山の節の初日は対象外", () => {
  const sites = planSites(D, [...sched(18, 12), ...sched(10, 11)], sched(18, 10));
  assert.deepEqual(sites.map((s) => [s.venueCode, s.pageDate, s.races.length]), [[18, "2026-12-13", 10], [10, D, 11]]);
  assert.equal(sites[0].url(sites[0].pageDate, 3), "https://www.boatrace-tokuyama.jp/modules/yosou/syussou.php?day=20261213&race=3&if=1");
  assert.equal(planSites(D, sched(18, 12), []).length, 0);
  assert.equal(planSites(D, sched(5, 12), sched(18, 12)).length, 0);
});

test("races_init 待ち: 前日の済み・知らせを持ち越さず、最後の起動では error", async () => {
  const state = { last_report: { date: "2026-12-13", mode: "live", settledVenues: [10, 18], alerts: [{ key: "x", text: "前日" }], health: { 18: { consecutiveFailDays: 0 } } } };
  const deps = { ...base, getSchedule: async () => { throw new Error("呼ばない"); } };
  const w = await runCommentRankRawJob(ctxOf({ mode: "live", state, racesInit: { mode: "live", last_target_date: "2026-12-13" } }), deps);
  assert.equal(w.incomplete, true);
  assert.deepEqual([w.report.settledVenues, w.report.alerts, w.report.date], [[], [], D]);
  assert.ok(w.report.health[18], "health は引き継ぐ");
  const last = await runCommentRankRawJob(ctxOf({ at: "2026-12-14T06:40:00+09:00", racesInit: { mode: "live", last_target_date: "2026-12-13" } }), deps);
  assert.equal(last.outcome, "error");
});

test("races_init が live でなければ待たない、D の races が0件は error", async () => {
  const got = await runCommentRankRawJob(ctxOf({ racesInit: { mode: "shadow", last_target_date: "2026-12-01" } }), { ...base, getSchedule: async () => [] });
  assert.equal(got.outcome, "error");
});

test("shadow: 徳山は D−1・三国は D のページを取り、表へ書かない", async () => {
  const urls = [];
  const got = await runCommentRankRawJob(ctxOf(), { ...base, getSchedule: bothDays(2, 2), fetchHtml: async (u) => (urls.push(u), pages(u)) });
  assert.deepEqual(urls.map((u) => u.match(/day=(\d+)/)[1]), ["20261213", "20261213", "20261214", "20261214"]);
  assert.equal(got.rowsParsed, 12);
  assert.equal(got.rowsWritten, 0);
  assert.equal(got.incomplete, false);
});

test("live: 書き手を呼び、両場を済みにする", async () => {
  let written = 0;
  const got = await runCommentRankRawJob(ctxOf({ mode: "live" }), { ...base, getSchedule: bothDays(1, 1), fetchHtml: async (u) => pages(u), write: async (_c, rows) => ((written = rows.length), { inserted: rows.length, returned: 0 }) });
  assert.equal(written, 12);
  assert.equal(got.rowsWritten, 12);
  assert.deepEqual(got.report.settledVenues, [10, 18]);
});

test("ページの 403（パスのブレーカー）: ジョブ自身を off にし、selfStopped と知らせを残す", async () => {
  const offs = [];
  const blockKey = "host:boatrace-tokuyama.jp/modules/yosou/syussou.php"; // 徳山のページのパスのキー（politeFetch の pathKeyOf の形）
  const got = await runCommentRankRawJob(ctxOf(), {
    ...base, getSchedule: bothDays(2, 2), stop: async (_c, job, why) => offs.push([job, why]),
    fetchHtml: async () => { throw new BreakerOpenError(blockKey, Date.now() + 60000); },
  });
  assert.equal(offs.length, 1);
  assert.equal(offs[0][0], "comment_rank_raw");
  assert.match(got.report.selfStopped, /徳山/);
  assert.equal(got.report.alerts[0].key, "self_stopped");
  assert.equal(got.outcome, undefined, "成功の形で report を残す");
});

test("ホストのブレーカー（429 等）は off にせず一時的な失敗。最後の起動で取り残しは error", async () => {
  const hostBreaker = async () => { throw new BreakerOpenError("host:boatrace-tokuyama.jp", Date.now() + 60000); };
  const mid = await runCommentRankRawJob(ctxOf(), { ...base, getSchedule: bothDays(1, 0), fetchHtml: hostBreaker });
  assert.equal(mid.incomplete, true);
  const last = await runCommentRankRawJob(ctxOf({ at: "2026-12-14T06:40:00+09:00" }), { ...base, getSchedule: bothDays(1, 0), fetchHtml: hostBreaker });
  assert.equal(last.outcome, "error");
});

test("開催の R のページの一部が空なら、書けた分を残して済みにしない（incomplete）", async () => {
  const got = await runCommentRankRawJob(ctxOf(), { ...base, getSchedule: bothDays(2, 0), fetchHtml: async (u) => (u.includes("race=2") ? "<html>準備中</html>" : tokuyamaHtml("架空")) });
  assert.equal(got.incomplete, true);
  assert.equal(got.rowsParsed, 6);
});

test("想定外のページは1日目で知らせ、空の場は2日続いたら知らせる", () => {
  assert.deepEqual(findCommentRankDriftAlerts({ 18: { lastReason: "unrecognized", consecutiveFailDays: 1 } }).map((a) => a.venueCode), ["18"]);
  assert.equal(findCommentRankDriftAlerts({ 10: { lastReason: "no_data_rows", consecutiveFailDays: 1 } }).length, 0);
  assert.equal(findCommentRankDriftAlerts({ 10: { lastReason: "no_data_rows", consecutiveFailDays: 2 } }).length, 1);
  assert.equal(findCommentRankDriftAlerts({ 10: { lastReason: "timeout", consecutiveFailDays: 9 } }).length, 0);
});
