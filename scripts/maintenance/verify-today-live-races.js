#!/usr/bin/env node
/**
 * 朝の一覧に当てる当日の races の今の締切・中止と、中止を除いた会場数・レース数の数え方を守る。
 * DB・ネットワークは使わない。
 */
import assert from "node:assert/strict";
import { liveDayCounts, liveRacesOfVenues } from "../../src/pure/todayLiveRaces.js";
import { isRaceCancelled } from "../../src/utils/raceCancellation.js";

const DATE = "2026-11-20";
const race = (placeCd, raceNo, startTime, cancellationStatus = null, result = null) => ({ date: DATE, placeCd, raceNo, startTime, cancellationStatus, result });
const live = liveRacesOfVenues([
  { races: [race(2, 1, "10:33"), race(2, 2, "11:00", "confirmed"), race(2, 3, "11:30", "tentative"), race(2, 4, "12:00", "confirmed", { rank1: 1 })] },
  { races: [race(4, 1, "10:40", "confirmed")] },
  {},
], isRaceCancelled);

assert.deepEqual([...live.cancelledRaceIds], [`${DATE}-02-02`, `${DATE}-04-01`], "中止は確定だけ。疑いと、結果のあるレースは残す");
assert.equal(live.startTimes.get(`${DATE}-02-01`), "10:33");
assert.deepEqual(liveDayCounts(live), { venue_count: 1, race_count: 3 }, "全レース中止の会場は会場数からも外す");

console.log("✅ verify-today-live-races: すべて通過");
