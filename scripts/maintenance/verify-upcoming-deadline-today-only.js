#!/usr/bin/env node
/**
 * まもなく締切のレース（selectUpcomingDeadlineRaces）が、today（JST）を渡されたとき date が今日より前の行を入れないことを守る。
 * 日付をまたいで開いたままの画面に前日の応答が残ると、時刻だけの比較では前日の大村1R を出し、昨日のレース詳細へ飛んでいた。
 */
import assert from "node:assert/strict";
import { pickUpcomingDeadlineRaces } from "../../src/utils/raceListDisplay.js";

const race = (date, raceNo, startTime) => ({ date, raceNo, startTime, racers: [] });
const venues = [
  { placeCd: 24, races: [race("2026-12-17", 1, "14:58"), race("2026-12-18", 2, "15:20")] },
];

const ids = (rows) => rows.map((r) => r.raceId);

// 今日を渡すと前日の行は入らない
assert.deepEqual(ids(pickUpcomingDeadlineRaces(venues, "14:00", { today: "2026-12-18" })), ["2026-12-18-24-02"]);
// 前日の応答だけが残っているとき、何も出さない（昨日のレースを出さない）
assert.deepEqual(
  pickUpcomingDeadlineRaces([{ placeCd: 24, races: [race("2026-12-17", 1, "14:58")] }], "14:00", { today: "2026-12-18" }),
  [],
);
// 今日より後の date は落とさない（時計を固定した E2E の録画が日付の違う応答を返しても節が空にならない）
assert.equal(pickUpcomingDeadlineRaces([{ placeCd: 24, races: [race("2026-12-19", 1, "14:58")] }], "14:00", { today: "2026-12-18" }).length, 1);
// today を渡さない呼び出し（ボット向け HTML）は今までどおり日付を見ない
assert.equal(pickUpcomingDeadlineRaces(venues, "14:00").length, 2);
console.log("verify-upcoming-deadline-today-only: OK");
