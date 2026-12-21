/**
 * verify-race-racer-form-ids.js — レースの調子（getRaceRacerFormBreakdown）が、番号の無い選手を racer_id の in() に入れないことの回帰テスト。
 *
 * 2026-12-20 の Supabase のログで race_entries?racer_id=in.(undefined) の 400 が1日377回出た。
 * 番号の無い行（racer_id が null・欠け）は過去の勝率を読まず、ほかの選手の行は今までどおり差を出す。
 * 実 Supabase へは接続しない（tier=ci）。
 */
import assert from "node:assert/strict";
import {
  createFakeSupabase,
  installLocalStorage,
  registerFakeServiceSupabase,
  setFakeSupabase,
} from "./verifyData/fakeServiceSupabase.js";

registerFakeServiceSupabase();
installLocalStorage();

const RACE = "2026-09-29-16-12";
const PAST = "2026-06-25-16-01";
const entries = [
  { race_id: RACE, boat_number: 1, player_name: "A", racer_id: 4001, win_rate: 7.0, local_win_rate: 6.5 },
  { race_id: RACE, boat_number: 2, player_name: "B", racer_id: null, win_rate: 5.0, local_win_rate: 5.0 },
  { race_id: RACE, boat_number: 3, player_name: "C", win_rate: 4.0, local_win_rate: 4.0 }, // racer_id の欠けた行
  { race_id: PAST, boat_number: 1, player_name: "A", racer_id: 4001, win_rate: 6.0, local_win_rate: 6.0 },
];
const fake = setFakeSupabase(createFakeSupabase({ race_entries: entries }));
const { getRaceRacerFormBreakdown } = await import("../../src/services/raceQueries.js");

const rows = await getRaceRacerFormBreakdown(RACE);

const inValues = fake.calls
  .flatMap((c) => c.filters)
  .filter(([op, col]) => op === "in" && col === "racer_id")
  .flatMap(([, , val]) => val);
assert.ok(inValues.length > 0, "番号のある選手の過去の勝率は読む");
assert.deepEqual(
  inValues.filter((v) => v == null),
  [],
  `racer_id の in() に null・undefined が入った: ${JSON.stringify(inValues.map(String))}`,
);
assert.equal(rows.find((r) => r.boat_number === 1).past_win_rate, 6.0);
assert.ok(Math.abs(rows.find((r) => r.boat_number === 1).delta - 1.0) < 1e-9);
assert.equal(rows.find((r) => r.boat_number === 3).past_win_rate, null);

console.log("✅ getRaceRacerFormBreakdown は番号の無い選手を racer_id の in() に入れない");
