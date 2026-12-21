#!/usr/bin/env node
/**
 * 会場カードとボット向け HTML の「次のレース」（findNextRace の1本）が、中止の確定したレースを飛ばし、時刻の欠けたレースは候補に残すこと（L 組11）。
 */
import assert from "node:assert/strict";
import { findNextRace } from "../../src/utils/raceListDisplay.js";

const race = (raceNumber, startTime, cancellationStatus = null) => ({ raceNumber, startTime, cancellationStatus });

// 中止の確定したレースは次にしない（前はボット側だけ 4R を次にしていた）
assert.equal(findNextRace([race(3, "11:00"), race(4, "11:30", "confirmed"), race(5, "12:00")], "11:10")?.raceNumber, 5);
// 全中止なら次は無い
assert.equal(findNextRace([race(1, "10:00", "confirmed"), race(2, "10:30", "confirmed")], "09:00"), null);
// 仮の中止（tentative）は次に残す（確定でないと除かない）
assert.equal(findNextRace([race(4, "11:30", "tentative")], "11:10")?.raceNumber, 4);
// 時刻の欠けたレースは候補に残す（除くと「終了」と誤って出る）
assert.equal(findNextRace([race(1, "10:00"), race(2, null)], "10:10")?.raceNumber, 2);
// 締切を過ぎたレースだけなら null
assert.equal(findNextRace([race(1, "10:00"), race(2, "10:30")], "11:00"), null);

console.log("verify-next-race-skips-cancelled: OK");
