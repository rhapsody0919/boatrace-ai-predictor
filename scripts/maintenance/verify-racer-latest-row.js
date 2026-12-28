/**
 * verify-racer-latest-row.js — 選手の最新の1走の読みを1本にまとめても、級・開催日・勝率・2連率・F・今節のモーターの値が変わらず、最新の1走の直の読みが1本であることを守る。
 *
 * 期待の値は、まとめる前の実装（origin/master e138758fc8）をこの同じデータと同じ時刻で呼んで出した物。時刻は固定する（実行の日に依らない）。
 * 実 Supabase へは接続しない（tier=ci）。
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  createFakeSupabase,
  installLocalStorage,
  registerFakeServiceSupabase,
  setFakeSupabase,
} from "./verifyData/fakeServiceSupabase.js";

const NOW = Date.parse("2027-12-10T03:00:00Z");
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...args) {
    super(...(args.length ? args : [NOW]));
  }
  static now() {
    return NOW;
  }
};

registerFakeServiceSupabase();
installLocalStorage();

const q1 = await import("../../src/services/racerQueries.js");
const q5 = await import("../../src/services/racerQueries5.js");
const q6 = await import("../../src/services/racerQueries6.js");
const motor = await import("../../src/services/motorQueries7.js");
const { clearCache } = await import("../../src/services/core.js");

const entry = (racer_id, race_id, i, over = {}) => ({
  racer_id, race_id, boat_number: (i % 6) + 1, grade: ["A1", "A2", "B1"][i % 3], win_rate: 4 + i / 10,
  local_win_rate: 3 + i / 10, global_2rate: 20 + i, f_count: i % 3, motor_number: 10 + i, ...over,
});
// 5001: ふつう（同じ日に2走）。5002: 最新の走の級・モーター番号が空。5003: 走が無い
const tables = {
  race_entries: [
    entry(5001, "2027-09-05-02-01", 1),
    entry(5001, "2027-12-09-02-03", 2),
    entry(5001, "2027-12-09-02-11", 3),
    entry(5002, "2027-12-01-04-05", 4),
    entry(5002, "2027-12-08-04-07", 5, { grade: null, motor_number: null }),
  ],
  racer_profiles: [],
  racer_news: [],
  race_series: [{ venue_code: 2, start_date: "2027-12-07", end_date: "2027-12-12" }],
  races: [], race_results: [], exhibition_data: [], venue_motor_stats: [], venue_motor_start_dates: [],
};

async function valuesOf(racerId) {
  clearCache();
  const fake = setFakeSupabase(createFakeSupabase(tables, { project: true, maxRows: 1000 }));
  // 画面と同じく同時に呼ぶ
  const [page, summary, latest, status] = await Promise.all([
    q5.getRacerPageData(racerId),
    q1.getRacerFormSummary(racerId),
    q6.getRacerLatestEntry(racerId),
    motor.getRacerCurrentMotorStatus(racerId, q1.getRacerLatestRow),
  ]);
  const newestReads = fake
    .queriesOn("race_entries")
    .filter((q) => q.filters.length === 1 && q.filters[0][1] === "racer_id").length;
  return { values: { page, summary, latest, status }, newestReads };
}
const digest = (v) => createHash("sha256").update(JSON.stringify(v ?? null)).digest("hex").slice(0, 16);
const digests = (values) => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, digest(v)]));

const results = {};
for (const id of [5001, 5002, 5003]) results[id] = await valuesOf(id);
if (process.env.PRINT) {
  for (const [id, r] of Object.entries(results)) console.log(id, JSON.stringify(digests(r.values)), r.newestReads, JSON.stringify(r.values));
  process.exit(0);
}
const EXPECTED = {
  5001: { page: "836754ba636f012f", summary: "a0402494232f6bd8", latest: "b9b831072a666051", status: "af4049f33d00683c" },
  5002: { page: "2dede3128d238ab7", summary: "82a56ef804432077", latest: "a0b3c5082b87b06c", status: "74234e98afe7498f" },
  5003: { page: "c0c50f396d70be15", summary: "74234e98afe7498f", latest: "74234e98afe7498f", status: "74234e98afe7498f" },
};
for (const [id, expected] of Object.entries(EXPECTED)) assert.deepEqual(digests(results[id].values), expected, id);
for (const [id, r] of Object.entries(results)) assert.equal(r.newestReads, 1, `${id}: 最新の1走の読み`);
console.log("verify-racer-latest-row: OK");
