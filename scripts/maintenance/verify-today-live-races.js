#!/usr/bin/env node
/**
 * 朝の一覧に当てる当日の races の今の締切・中止と、中止を除いた会場数・レース数・注意度の総数の数え方を守る。
 * DB・ネットワークは使わない。
 */
import assert from "node:assert/strict";
import { withLiveRaces } from "../../src/pure/todayInCautionNotes.js";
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

const row = (v, n, start_time) => ({ race_id: `${DATE}-0${v}-0${n}`, venue_code: v, race_number: n, start_time, pct: 60, n: 12000, level: "high", round: "other" });
const dayOf = (races) => ({ notes: { inCaution: { version: 1, through: null, basePct: 45, racesTotal: 9, counted: races.length, races } } });
const day = dayOf([row(2, 1, "10:30:00"), row(2, 2, "11:00:00")]);
const numbers = (d, l) => {
  const { racesTotal, counted, cancelled } = withLiveRaces(d, l).notes.inCaution;
  return [racesTotal, counted, cancelled];
};
assert.deepEqual(numbers(day, live), [3, 1, 2], "総数と外した件数は今の全レースで数える（注意度の無いレースの中止も入る）");
assert.deepEqual(numbers(day, { ...live, raceIds: undefined }), [8, 1, 1], "全レースが分からなければ、注意度のあるレースの中止だけを引く");
assert.deepEqual(numbers(dayOf([row(5, 1, "10:30:00")]), { ...live, raceIds: new Set() }), [1, 1, 0], "総数は注意度の件数を下回らない");
assert.equal(numbers(dayOf([]), live)[1], 0, "注意度が1件も無い日はそのまま");

console.log("✅ verify-today-live-races: すべて通過");
