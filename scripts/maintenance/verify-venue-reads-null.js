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
const reply = (input) => {
  const table = /rest\/v1\/(\w+)/.exec(decodeURIComponent(String(input?.url ?? input)))?.[1];
  if (!table) return new Response("{}", { status: 404 });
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
everyEmpty = false;
nulled = "exhibition_data";
const picks = await venuePicksRead.load({ date: day, venueCode: 5 });
expect("欠場の読みの本文が null なら、欠場なしにせず印を付ける", picks.absentFailed === true);
await vite.close();
process.exit(outcomes.every(Boolean) ? 0 : 1);
