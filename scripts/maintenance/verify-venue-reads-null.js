#!/usr/bin/env node
/**
 * 会場の画面の読みが、表の本文が null の応答（supabase-js が例外にしない 5xx）を0件にせず失敗にし、0件（[]）は失敗にしないことを守る
 *
 * 結果・直前情報・潮・節・出目・決まり手・AI の見込み（ADR-0089 決定5・0126）。取得は偽の fetch が返す。DB・.env は要らない。
 * 使い方: node scripts/maintenance/verify-venue-reads-null.js
 */
import { createServer } from "vite";

const day = "2027-01-02";
const raceId = `${day}-05-01`;
const rows = {
  races: [{ race_id: raceId, venue_code: 5, race_number: 1, start_time: "18:28:00", cancellation_status: null }],
  race_results: [{ race_id: raceId, rank1: 1, payout_trio: 900, winning_technique: "逃げ", race_status: null }],
  race_conditions: [{ race_id: raceId, wind_speed: "3" }],
  race_start_timings: [],
  exhibition_data: [],
  tide_station_daily: [],
  race_series: [],
  outcome_distribution: [],
  winning_technique_stats: [],
  outer_alert_predictions: [{ race_id: raceId, p_win: [0.4, 0.2, 0.1, 0.1, 0.1, 0.1] }],
};
let nulled = "";
let everyEmpty = false;
const urls = [];
const reply = (input) => {
  const url = decodeURIComponent(String(input?.url ?? input));
  const table = /rest\/v1\/(\w+)/.exec(url)?.[1];
  if (!table) return new Response("{}", { status: 404 });
  urls.push(url);
  const body = table === nulled ? null : everyEmpty ? [] : (rows[table] ?? []);
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
};
globalThis.fetch = async (input) => reply(input);

Object.assign(process.env, { VITE_SUPABASE_URL: "http://127.0.0.1:1", VITE_SUPABASE_ANON_KEY: "dummy" });
const print = console.log;
console.log = console.warn = console.error = () => {};
const outcomes = [];
const expect = (label, ok) => {
  outcomes.push(ok);
  print(`${ok ? "OK  " : "FAIL"} ${label}`);
};

// envDir は無い場所にする（手元の .env を読まない）
const vite = await createServer({ configFile: false, envDir: "scripts/maintenance/no-env", logLevel: "error", server: { middlewareMode: true, hmr: false, watch: null } });
// パスは src/ から書く（どの製品のファイルを守る verify かを guard-weakening が読む）
const load = (path) => vite.ssrLoadModule(`/${path}`);
const { fetchOutcomeDistribution, fetchWinningTechniqueStats } = await load("src/services/venueQueries.js");
const { fetchVenueDaySummary } = await load("src/services/venueQueries2.js");
const { fetchVenueDayConditions, getTideStationDays } = await load("src/services/venueQueries3.js");
const { fetchSeriesOfDate } = await load("src/services/scheduleQueries.js");
const { getAiPicksDay, venuePicksRead } = await load("src/services/predictionQueries5.js");

// [名前, 読み, 読む表]
const reads = [
  ["出目分布", () => fetchOutcomeDistribution(5), ["outcome_distribution"]],
  ["決まり手", () => fetchWinningTechniqueStats(5), ["winning_technique_stats"]],
  ["この日の結果", () => fetchVenueDaySummary(5, day), ["races", "race_results"]],
  ["直前情報", () => fetchVenueDayConditions(5, day), ["races", "race_conditions"]],
  ["潮", () => getTideStationDays("TK", day), ["tide_station_daily"]],
  ["節", () => fetchSeriesOfDate(5, day), ["race_series"]],
  ["AI の見込み", () => getAiPicksDay(day, { venueCode: 5 }), ["outer_alert_predictions", "races", "race_start_timings", "race_results"]],
];
for (const [name, read, tables] of reads) {
  nulled = "";
  everyEmpty = false;
  expect(`${name}: 読めれば失敗にしない`, await read().then(() => true, () => false));
  for (nulled of tables) expect(`${name}: ${nulled} の本文が null なら失敗`, await read().then(() => false, () => true));
  nulled = "";
  everyEmpty = true;
  expect(`${name}: 0件は失敗にしない`, await read().then(() => true, () => false));
}
// 読めた時の値と、読む範囲（会場・日付・列）は変えていない
nulled = "";
everyEmpty = false;
const summary = await fetchVenueDaySummary(5, day);
expect("この日の結果: 本数と逃げの率を数える", summary.raceCount === 1 && summary.payoutCount === 1 && summary.avgPayout === 900 && summary.nigeRate === 100);
everyEmpty = true;
expect("出目分布: 0件でも空の分布の形を返す", (await fetchOutcomeDistribution(5)) != null);
const emptyError = await fetchVenueDaySummary(5, day).then((r) => r.raceCount === 0, () => false);
expect("この日の結果: 0件は0本", emptyError);
everyEmpty = false;
nulled = "races";
expect("この日の結果: 失敗の文に表の名前を出す", await fetchVenueDaySummary(5, day).then(() => false, (e) => e.message.includes("races")));
nulled = "";
urls.length = 0;
await getTideStationDays("TK", day);
await fetchSeriesOfDate(5, day);
await getAiPicksDay(day, { venueCode: 5 });
const asked = (table, part) => urls.some((u) => u.includes(`/${table}?`) && u.includes(part));
expect("潮: その観測点を読む", asked("tide_station_daily", "station_code=eq.TK"));
expect("節: 節の組み立てに要る列を読む", asked("race_series", "total_days,class_code,kind&"));
expect("AI の見込み: その日の分を読む", asked("outer_alert_predictions", `race_date=eq.${day}`));
expect("AI の見込み: レースは race_id で引く", asked("races", "race_id=in."));
nulled = "exhibition_data";
const picks = await venuePicksRead.load({ date: day, venueCode: 5 });
expect("欠場の読みの本文が null なら、欠場なしにせず印を付ける", picks.absentFailed === true);
await vite.close();
process.exit(outcomes.every(Boolean) ? 0 : 1);
