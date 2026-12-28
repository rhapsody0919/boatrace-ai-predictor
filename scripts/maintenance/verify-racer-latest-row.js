/**
 * verify-racer-latest-row.js — 選手の最新の1走の読みを1本にまとめても、級・開催日・勝率・2連率・F・今節のモーターと、同じ読み口の選手ページの値が変わらず、最新の1走の直の読みが1本であることを守る。
 *
 * 期待の値は、まとめる前の実装（origin/master e138758fc8）をこの同じデータと同じ時刻で呼んで出した物。実 Supabase へは接続しない（tier=ci）。
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mock } from "node:test";
import * as fakes from "./verifyData/fakeServiceSupabase.js";

mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-12-10T03:00:00Z") }); // 実行の日に依らない
fakes.registerFakeServiceSupabase();
fakes.installLocalStorage();

const racer = await import("../../src/services/racerQueries.js");
const page = await import("../../src/services/racerQueries5.js");
const run = await import("../../src/services/racerQueries6.js");
const motor = await import("../../src/services/motorQueries7.js");

const entry = (racer_id, race_id, i, over = {}) => ({
  racer_id, race_id, boat_number: (i % 6) + 1, grade: ["A1", "A2", "B1"][i % 3], win_rate: 4 + i / 10,
  local_win_rate: 3 + i / 10, global_2rate: 20 + i, f_count: i % 3, l_count: i % 2, motor_number: 10 + i, ...over,
});
// 5001: ふつう（同じ日に2走、今日も走る）。5002: 最新の走の級・モーター番号が空。5003: 走が無い
const entries = [
  entry(5001, "2027-09-05-02-01", 1),
  entry(5001, "2027-12-09-02-03", 2),
  entry(5001, "2027-12-10-02-04", 4),
  entry(5001, "2027-12-10-02-11", 3),
  entry(5002, "2027-12-01-04-05", 4),
  entry(5002, "2027-12-08-04-07", 5, { grade: null, motor_number: null }),
];
const profile = (racer_id, registration_period, branch) => ({ racer_id, name: `選手${racer_id}`, name_kana: "センシュ", birth_date: "2000-01-02", height_cm: 170, weight_kg: 52, blood_type: "A", hometown: "愛知", branch, registration_period });
const profiles = [profile(5001, "第140期", "愛知"), profile(5002, "第138期", null), profile(5003, "第120期", "大阪")];
const tables = {
  race_entries: entries,
  racer_profiles: profiles,
  racer_news: [{ id: 1, racer_id: 5001, title: "t", created_at: "2027-12-01" }],
  race_series: [{ venue_code: 2, start_date: "2027-12-07", end_date: "2027-12-12" }],
  races: entries.map((e) => ({ race_id: e.race_id, start_time: "15:30:00", venue_code: 2, race_grade: "ippan" })),
  race_results: [{ race_id: "2027-12-10-02-04", rank1: 5, rank2: 1, rank3: 2, race_status: null, refund_boats: [] }],
  race_conditions: [{ race_id: "2027-12-10-02-04", series_day: 4 }],
  race_start_timings: [{ race_id: "2027-12-10-02-11", boat_number: 4, is_flying: true }],
  racer_period_stats: [{ racer_id: 5001, period_year: 2027, period_no: 2, win_rate: 6.1, avg_st: 0.15, grade: "A1" }],
  exhibition_data: [], venue_motor_stats: [], venue_motor_start_dates: [], racer_aggregated_stats: [],
};

async function valuesOf(id) {
  const fake = fakes.setFakeSupabase(fakes.createFakeSupabase(tables, { project: true, maxRows: 1000 }));
  // 画面と同じく同時に呼ぶ
  const [data, summary, latest, status] = await Promise.all([
    page.getRacerPageData(id),
    racer.getRacerFormSummary(id),
    run.getRacerLatestEntry(id),
    motor.getRacerCurrentMotorStatus(id, racer.getRacerLatestRow),
  ]);
  const newestReads = fake
    .queriesOn("race_entries")
    .filter((q) => q.filters.length === 1 && q.filters[0][1] === "racer_id").length;
  const [today, flying, rookie, branches, periods] = await Promise.all([
    run.getRacerTodayRuns(id, "2027-12-10"),
    run.getRacerFlyingMaterial(id, "2027-11-01"),
    page.getRacerRookieYear(id),
    page.getRacerBranches([id]),
    page.getRacerAllPeriodStats(id),
  ]);
  const values = {
    data, summary, latest, status, today, rookie, periods,
    flying: [flying.entries, [...flying.flyingKeys]], branches: [...branches],
  };
  return { values, newestReads };
}
const digest = (v) => createHash("sha256").update(JSON.stringify(v ?? null)).digest("hex").slice(0, 16);

const results = {};
for (const id of [5001, 5002, 5003]) results[id] = await valuesOf(id);
const digests = Object.fromEntries(Object.entries(results).map(([id, r]) => [id, digest(r.values)]));
if (process.env.PRINT) {
  console.log("DIGESTS", JSON.stringify(digests), Object.values(results).map((r) => r.newestReads).join(","));
  console.log(JSON.stringify(results[5001].values));
  process.exit(0);
}
const EXPECTED = { 5001: "9ae4da9dbb9ed59b", 5002: "fcfb180daaf2d5d0", 5003: "f9f113afe45b5b1d" };
assert.deepEqual(digests, EXPECTED);
for (const [id, r] of Object.entries(results)) assert.equal(r.newestReads, 1, `${id}: 最新の1走の読み`);
console.log("verify-racer-latest-row: OK");
