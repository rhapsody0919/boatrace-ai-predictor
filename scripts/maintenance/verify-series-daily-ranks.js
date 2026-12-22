#!/usr/bin/env node
/**
 * 今節の日ごとの順位（seriesDailyRanks）が、途中帰郷を帰った日の翌日から外し、併催は表示の開催の選手だけで数え、予選の後の日を並べず、同率を同じ順位にすることを照らす。
 *
 * 途中帰郷の選手を残す・前の日から外す・併催の別の開催の選手を混ぜる・予選の後も順位を伸ばすと、
 * レースボードの「今節の順位表」（旧題「今節の順位の推移」）が公式とも当サイトの得点率とも合わない線になる（race-board.md §3、R3a）。
 *
 *   node scripts/maintenance/verify-series-daily-ranks.js
 */
import assert from "node:assert/strict";
import { seriesDailyRanks } from "../../src/pure/seriesDailyRanks.js";

const DAYS = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"];
let raceNo = 0;
// 1走: finish 着（1〜6）。ほかの着は別の艇番で埋める（rank1 があるので「実施された」走）
const run = (racerId, day, finish, stage = "予選") => {
  raceNo += 1;
  const r = { raceId: `${day}-12-${String((raceNo % 12) + 1).padStart(2, "0")}`, racerId, raceStage: stage, boatNumber: 1 };
  const others = [2, 3, 4, 5, 6];
  for (let pos = 1; pos <= 6; pos += 1) r[`rank${pos}`] = pos === finish ? 1 : others.shift();
  return r;
};

// 4人: 101 は毎日1着、102 は毎日2着、103 は1日目3着・2日目1着で帰郷（3日目から走らない）、104 は毎日4着
const entries = [
  ...DAYS.slice(0, 3).map((d) => run(101, d, 1)),
  ...DAYS.slice(0, 3).map((d) => run(102, d, 2)),
  run(103, DAYS[0], 3), run(103, DAYS[1], 1),
  ...DAYS.slice(0, 3).map((d) => run(104, d, 4)),
  // 表示のレースの日（4日目）の前の走: 101・102・104 は走り、103 は走らない（途中帰郷の判定の材料）
  run(101, DAYS[3], 1), run(102, DAYS[3], 2), run(104, DAYS[3], 4),
];

const board = { entries, prelimEndRaceId: null, seriesRacerIds: null };
const r = seriesDailyRanks(board, [101, 102, 103, 104], DAYS[3]);
assert.deepEqual(r.days, DAYS.slice(0, 3), "表示のレースの日より前の日だけ");
// 1日目: 101(10) 102(8) 103(6) 104(4)
// 2日目: 101(10) 103(8, (6+10)/2) 102(8) 104(4) → 103 と 102 は同率で2位、104 は4位
// 3日目: 103 は2日目に最後に走って帰郷 → 3日目から外す。101 102 104 の3人
assert.deepEqual(r.byRacer.get(101), [1, 1, 1]);
assert.deepEqual(r.byRacer.get(102), [2, 2, 2]);
assert.deepEqual(r.byRacer.get(103), [3, 2, null], "帰った日（2日目）までは順位に入り、翌日から外す");
assert.deepEqual(r.byRacer.get(104), [4, 4, 3]);
assert.deepEqual(r.sizes, [4, 4, 3]);

// 併催: seriesRacerIds がある時は、その開催の選手だけで数える（103 を別の開催とする）
const joint = seriesDailyRanks({ ...board, seriesRacerIds: [101, 102, 104] }, [101, 102, 103, 104], DAYS[3]);
assert.deepEqual(joint.byRacer.get(103), [null, null, null], "別の開催の選手は順位を付けない");
assert.deepEqual(joint.byRacer.get(104), [3, 3, 3]);
assert.deepEqual(joint.sizes, [3, 3, 3]);

// 予選の終わり（2日目の最後）より後の日は並べない
const prelim = seriesDailyRanks({ ...board, prelimEndRaceId: `${DAYS[1]}-12-12` }, [101], DAYS[3]);
assert.deepEqual(prelim.days, DAYS.slice(0, 2));

// まだ走っていない選手・材料が無い時
assert.deepEqual(seriesDailyRanks(board, [999], DAYS[3]).byRacer.get(999), [null, null, null]);
const none = seriesDailyRanks(null, [101], DAYS[3]);
assert.deepEqual(none.days, []);
assert.deepEqual(none.byRacer.get(101), []);

console.log("OK: verify-series-daily-ranks");
