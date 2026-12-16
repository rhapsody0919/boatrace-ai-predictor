#!/usr/bin/env node
/**
 * /races の最初の画面に出す日の選び方（pickResultDate）と、場のチップの作り方（venueChipsOf）。
 *
 * 1. 昨日（JST）に結果のあるレースがあれば昨日。結果が1つも無い昨日（取り込み前・全場休み）は、直近で結果のある日に切り替える
 * 2. 昨日より後の日は選ばない（本日・先の日は「昨日の結果」ではない）
 * 3. 一覧が空のときは昨日のまま（取れなければ画面が失敗か「開催なし」を出す。失敗を別の日の結果にしない）
 * 4. 場のチップは開催した場だけを、場のコード順に1つずつ
 */
import assert from "node:assert/strict";
import { pickResultDate, venueChipsOf } from "../../src/pages/RaceHistoryLogic.js";

const day = (date, finishedRaces) => ({ date, totalRaces: 12, finishedRaces });

assert.deepEqual(pickResultDate([day("2026-12-15", 3), day("2026-12-14", 12), day("2026-12-13", 12)], "2026-12-14"), {
  date: "2026-12-14",
  isYesterday: true,
});
assert.deepEqual(pickResultDate([day("2026-12-14", 0), day("2026-12-13", 12)], "2026-12-14"), {
  date: "2026-12-13",
  isYesterday: false,
});
assert.deepEqual(pickResultDate([day("2026-12-16", 12)], "2026-12-14"), { date: "2026-12-14", isYesterday: true });
assert.deepEqual(pickResultDate([], "2026-12-14"), { date: "2026-12-14", isYesterday: true });
assert.deepEqual(
  venueChipsOf([
    { venueCode: "5", venue: "多摩川" },
    { venueCode: 1, venue: "桐生" },
    { venueCode: 5, venue: "多摩川" },
  ]),
  [
    { venueCode: 1, venueName: "桐生" },
    { venueCode: 5, venueName: "多摩川" },
  ],
);
console.log("verify-races-yesterday-pick: すべて通った");
