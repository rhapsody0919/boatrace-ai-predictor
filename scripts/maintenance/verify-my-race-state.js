#!/usr/bin/env node
/**
 * /my のレースの状態の札（中止・1着・締切済・展示あり／展示前）と、レースボードの前・次の R の選び（myRaceState.js）を照らす。
 *
 * 状態がずれると今日のボードの「気になるレース」とレースボードの上の札が別のことを言い、前後の R を取り違えると
 * 「次のR」で別の場や飛んだ R を開く（spec §5・race-board.md §2、R1b）。
 *
 *   node scripts/maintenance/verify-my-race-state.js
 */
import assert from "node:assert/strict";
import { hasExhibitionValue, neighborRaces, raceStateLabel } from "../../src/components/my/myRaceState.js";

const t = (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key);
const race = (over) => ({ raceId: "x", venueCode: 12, raceNumber: 7, startTime: "15:30:00", exhibitionData: [], result: null, cancellationStatus: null, ...over });

// 中止は確定だけ。疑い（tentative）は中止にしない。結果があれば中止にしない
assert.equal(raceStateLabel(race({ cancellationStatus: "confirmed" }), "10:00", t), "myBoard.pins.cancelled");
assert.equal(raceStateLabel(race({ cancellationStatus: "tentative" }), "10:00", t), "myBoard.pins.beforeExhibition");
assert.equal(raceStateLabel(race({ cancellationStatus: "confirmed", result: { rank1: 3 } }), "10:00", t), 'myBoard.pins.winner:{"boat":3}');
// 締切の時刻ちょうどは締切済。前の日は "24:00" でどの締切より後。時刻が無い（先の日）は締切で判定しない
assert.equal(raceStateLabel(race(), "15:30", t), "myBoard.pins.closed");
assert.equal(raceStateLabel(race({ startTime: "23:59" }), "24:00", t), "myBoard.pins.closed");
assert.equal(raceStateLabel(race(), null, t), "myBoard.pins.beforeExhibition");
// 展示は展示タイムか ST のどちらかの値。体重だけの行は展示に数えない（BOA-500）
assert.equal(hasExhibitionValue(race({ exhibitionData: [{ boat_number: 1, exhibition_time: null, start_timing: null }] })), false);
assert.equal(hasExhibitionValue(race({ exhibitionData: [{ boat_number: 1, exhibition_time: null, start_timing: 0.12 }] })), true);
assert.equal(hasExhibitionValue(race({ exhibitionData: null })), false);
assert.equal(raceStateLabel(race({ exhibitionData: [{ exhibitionTime: 6.81 }] }), "10:00", t), "myBoard.pins.exhibited");

// 前・次の R: 同じ場だけ・並びの順に依らない・飛んだ R（中止で取りが無い等）は隣の有る R・端は null
const day = [
  race({ venueCode: 12, raceNumber: 9, raceId: "12-9" }), race({ venueCode: 12, raceNumber: 1, raceId: "12-1" }),
  race({ venueCode: 3, raceNumber: 6, raceId: "3-6" }), race({ venueCode: 12, raceNumber: 5, raceId: "12-5" }),
  race({ venueCode: 12, raceNumber: 7, raceId: "12-7" }), race({ venueCode: 3, raceNumber: 8, raceId: "3-8" }),
];
const ids = ({ prev, next }) => [prev?.raceId ?? null, next?.raceId ?? null];
assert.deepEqual(ids(neighborRaces(day, day[4])), ["12-5", "12-9"]);
assert.deepEqual(ids(neighborRaces(day, day[1])), [null, "12-5"]);
assert.deepEqual(ids(neighborRaces(day, day[0])), ["12-7", null]);
assert.deepEqual(ids(neighborRaces(day, day[2])), [null, "3-8"]);
assert.deepEqual(ids(neighborRaces([], day[4])), [null, null]);

console.log("OK: verify-my-race-state（状態の札・前後の R）");
