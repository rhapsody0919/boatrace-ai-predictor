/**
 * verify-racer-entries-shared.js — 選手ページの成績の取得で race_entries・race_results・races の読みをまとめても、返る値（母数・期間・条件）が変わらず、直の読みが race_entries 4本・race_results 1本・races 1本であることを守る。
 *
 * 期待の値は、まとめる前の実装（origin/master a86f9f9bf3）をこの同じデータと同じ時刻で呼んで出した物。時刻は固定する（実行の日に依らない）。
 * データは期間の境目（90日・104日・180日・730日の前後）に走を置く。実 Supabase へは接続しない（tier=ci）。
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
const q2 = await import("../../src/services/racerQueries2.js");
const q3 = await import("../../src/services/racerQueries3.js");
const { clearCache } = await import("../../src/services/core.js");

const RACER = 5001;
const OLD_ONLY = 5002; // 104日より前の走しか無い選手
const ago = (days) => new RealDate(NOW - days * 86400000).toISOString().slice(0, 10);
const DAYS = [0, 1, 30, 89, 90, 91, 100, 104, 105, 179, 180, 181, 400, 729, 730, 731];
const runs = [
  ...DAYS.flatMap((d, i) => [1, 2].map((no) => ({ racer: RACER, d, i: i * 2 + no, no }))),
  ...[150, 200].map((d, i) => ({ racer: OLD_ONLY, d, i: 100 + i, no: 3 })),
];
const raceId = (r) => `${ago(r.d)}-${String((r.i % 3) + 1).padStart(2, "0")}-${String(r.no).padStart(2, "0")}`;
const tables = {
  race_entries: runs.map((r) => ({
    racer_id: r.racer,
    race_id: raceId(r),
    boat_number: (r.i % 6) + 1,
    win_rate: 4 + r.i / 100,
    local_win_rate: 3 + r.i / 100,
  })),
  races: runs.map((r) => ({ race_id: raceId(r), venue_code: (r.i % 3) + 1, race_grade: "ippan" })),
  race_results: runs.map((r) => ({
    race_id: raceId(r),
    rank1: r.i % 4 === 0 ? (r.i % 6) + 1 : ((r.i + 1) % 6) + 1,
    rank2: r.i % 4 === 1 ? (r.i % 6) + 1 : ((r.i + 2) % 6) + 1,
    rank3: ((r.i + 3) % 6) + 1,
    winning_technique: ["逃げ", "差し", "まくり"][r.i % 3],
    payout_win: 100 + r.i * 10,
    payout_place_1: 100 + r.i,
    payout_place_2: 200 + r.i,
    race_status: null,
  })),
  exhibition_data: runs.map((r) => ({ race_id: raceId(r), boat_number: (r.i % 6) + 1, exhibition_time: 6.7 + r.i / 1000 })),
  race_conditions: [],
  race_start_timings: [],
};

async function valuesOf(racerId) {
  clearCache();
  const fake = setFakeSupabase(createFakeSupabase(tables, { project: true, maxRows: 1000 }));
  // 画面と同じく同時に呼ぶ
  const [summary, trend, technique, exhibition, boatReturn, venue, history] = await Promise.all([
    q1.getRacerFormSummary(racerId),
    q1.getRacerFormTrend(racerId),
    q1.getRacerTechniqueProfile(racerId),
    q3.getExhibitionTimeTrend(racerId),
    q3.getRacerBoatReturnRate(racerId),
    q2.getRacerVenueStats(racerId),
    q2.getRacerRaceHistory(racerId),
  ]);
  // 同数の決まり手の並びは、まとめる前は ORDER BY の無い読みの返す順で決まっていた（DB は約束しない）。中身だけを照らす
  technique.techniques.sort((a, b) => b.count - a.count || a.technique.localeCompare(b.technique, "ja"));
  return {
    values: { summary, trend, technique, exhibition, boatReturn, venue, history },
    entryReads: fake.queriesOn("race_entries").length,
    raceReads: [fake.queriesOn("race_results").length, fake.queriesOn("races").length],
  };
}
const digest = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 16);
const digests = (values) => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, digest(v)]));

const main = await valuesOf(RACER);
const old = await valuesOf(OLD_ONLY);
if (process.env.PRINT) {
  console.log(JSON.stringify({ main: digests(main.values), old: digests(old.values), reads: [main.entryReads, old.entryReads] }));
  console.log(JSON.stringify(main.values.summary), main.values.trend.trend.length, main.values.technique.win_count, main.values.history.length);
  process.exit(0);
}
const EXPECTED = {
  main: {
    summary: "f2b2b1434f6677ef", trend: "eee86f980e921b6d", technique: "4076d63531c62109", exhibition: "b5d715b176188903",
    boatReturn: "6594d4914e9c64a8", venue: "62d2cdcfdc4bc90c", history: "f508b38eb95eab56",
  },
  old: {
    summary: "b84b6b5fe64a09a0", trend: "6a11a2b2f936fa41", technique: "8ca19c48ba269e7d", exhibition: "6a11a2b2f936fa41",
    boatReturn: "d136114a196231b5", venue: "4f53cda18c2baa0c", history: "da4010be42fa2bb1",
  },
};
assert.deepEqual(digests(main.values), EXPECTED.main);
assert.deepEqual(digests(old.values), EXPECTED.old);
assert.equal(main.entryReads, 4, "race_entries の読み（走の一覧・最新の1走・約90日前の値・勝率の推移）");
assert.deepEqual(main.raceReads, [1, 1], "race_results・races の読み");
console.log("verify-racer-entries-shared: OK");
