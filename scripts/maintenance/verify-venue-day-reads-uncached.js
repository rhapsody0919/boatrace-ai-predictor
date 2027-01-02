#!/usr/bin/env node
/**
 * 会場の画面の「この日の結果・直前情報・節・出目・決まり手」の読みに、控えを持たず失敗を throw する本体があり、旧い入口は控えることを守る
 *
 * ADR-0126。取得は偽の fetch が返す。DB・.env は要らない。使い方: node scripts/maintenance/verify-venue-day-reads-uncached.js
 */
import { createServer } from "vite";

const failures = [];
function check(label, ok, detail = "") {
  if (!ok) failures.push(label);
  console.log([ok ? "OK  " : "FAIL", label, ok ? "" : detail].join(" ").trimEnd());
}

Object.assign(process.env, { VITE_SUPABASE_URL: "http://127.0.0.1:1", VITE_SUPABASE_ANON_KEY: "dummy" });
const log = console.log;
console.log = (...args) => (/^\[(getOutcomeDistribution|Cache)/.test(String(args[0])) ? undefined : log(...args));
console.error = () => {};
console.warn = () => {};

const raceId = "2027-01-02-05-01";
const tables = {
  races: [{ race_id: raceId }],
  race_results: [{ race_id: raceId, rank1: 1, payout_trio: 12000, winning_technique: "逃げ", race_status: null, actual_course_1: 1 }],
  race_conditions: [{ race_id: raceId, wind_direction: "北", wind_speed: "3", wave_height: "2", weather_observed_at: null }],
  race_series: [{ start_date: "2027-01-01", end_date: "2027-01-06", title: "記念", grade: "G1", venue_code: 5, total_days: 6, class_code: "G1", kind: "g1" }],
  outcome_distribution: [{ first_boat: 1, second_boat: 2, third_boat: 3, count_90days: 4, probability: 10, avg_payout: 900, total_races: 40, last_updated: "2027-01-01" }],
  winning_technique_stats: [{ venue_code: 5, boat_number: 1, technique: "逃げ", percentage: 90, count: 9, total_wins: 10, last_updated: "2027-01-01" }],
};
const urls = [];
let down = false;
globalThis.fetch = async (input) => {
  const url = decodeURIComponent(String(input?.url ?? input));
  urls.push(url);
  const table = /rest\/v1\/(\w+)/.exec(url)?.[1];
  const status = down ? 400 : table ? 200 : 404;
  return new Response(JSON.stringify(status === 200 ? (tables[table] ?? []) : { message: "down" }), { status, headers: { "content-type": "application/json" } });
};
const asked = (table) => urls.filter((url) => url.includes(`rest/v1/${table}?`)).at(-1) ?? "";

// envDir は無い場所にする（手元の .env を読まない）
const vite = await createServer({ appType: "custom", envDir: "scripts/maintenance/no-env", logLevel: "error", server: { middlewareMode: true, hmr: false, watch: null } });
try {
  // パスは src/ から書く（どの製品のファイルを守る verify かを guard-weakening が読む）
  const load = (path) => vite.ssrLoadModule(`/${path}`);
  const day = await load("src/services/venueQueries2.js");
  const water = await load("src/services/venueQueries3.js");
  const schedule = await load("src/services/scheduleQueries.js");
  const venue = await load("src/services/venueQueries.js");

  // [名前, 本体, 旧い入口, 引数, 主に読む表, 条件]
  const reads = [
    ["この日の結果", day.fetchVenueDaySummary, day.getVenueDaySummary, [5, "2027-01-02"], "races", ["race_date=eq.2027-01-02", "venue_code=eq.5"]],
    ["直前情報", water.fetchVenueDayConditions, water.getVenueDayConditions, [5, "2027-01-02"], "races", ["race_date=eq.2027-01-02", "venue_code=eq.5"]],
    ["節", schedule.fetchSeriesOfDate, schedule.getSeriesOfDate, [5, "2027-01-02"], "race_series", ["venue_code=eq.5", "start_date=lte.2027-01-02"]],
    ["出目分布", venue.fetchOutcomeDistribution, venue.getOutcomeDistribution, [5], "outcome_distribution", ["venue_code=eq.5"]],
    ["決まり手", venue.fetchWinningTechniqueStats, venue.getWinningTechniqueStats, [5], "winning_technique_stats", ["venue_code=eq.5"]],
  ];
  for (const [name, inner, old, args, table, filters] of reads) {
    urls.length = 0;
    const fresh = await inner(...args);
    await inner(...args);
    const twice = urls.length;
    check(`${name}: 本体は控えない`, twice >= 2 && twice % 2 === 0, urls.join());
    check(`${name}: 会場と日で絞る`, filters.every((part) => asked(table).includes(part)), asked(table));
    const kept = await old(...args);
    const once = urls.length;
    await old(...args);
    check(`${name}: 旧い入口は控える`, once > twice && urls.length === once);
    check(`${name}: 旧い入口と本体の返りは同じ`, JSON.stringify(kept) === JSON.stringify(fresh), JSON.stringify([fresh, kept]));
    down = true;
    check(`${name}: 失敗は本体が throw`, await inner(...args).then(() => false, () => true));
    down = false;
  }
  urls.length = 0;
  const none = await day.getVenueDaySummary(null, null);
  check("会場か日が無ければ、読まずに空の集計", urls.length === 0 && !none.fetchFailed && none.raceCount === 0 && none.payoutCount === 0);
  const s = await day.fetchVenueDaySummary(5, "2027-01-02");
  check(
    "この日の結果の集計（1号艇の逃げ・万舟の1レース）",
    s.raceCount === 1 && s.payoutCount === 1 && s.avgPayout === 12000 && s.manshuRate === 100 && s.nigeRate === 100 &&
      s.techniqueCounts["逃げ"] === 1 && s.entryCourseWinCounts[1] === 1 && s.entryCourseWinCounts[2] === 0,
    JSON.stringify(s),
  );
} finally {
  await vite.close();
}
process.exit(failures.length ? 1 : 0);
