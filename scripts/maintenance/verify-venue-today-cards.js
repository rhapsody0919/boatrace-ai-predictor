#!/usr/bin/env node
// /my「お気に入り会場の今日」の会場カード: 並びは次の締切が早い順・開催なしは最後、イン1着は確定したレースだけ数える、締切までの分
import assert from "node:assert/strict";
import { buildVenueTodayCards, inWinsOf, minutesUntil } from "../../src/pure/venueTodayCards.js";

const race = (raceNumber, startTime, extra = {}) => ({ raceNumber, startTime, raceGrade: "G1", raceTitle: "記念", seriesDay: 3, isFinalDay: false, cancellationStatus: null, result: null, ...extra });
const isCancelled = (r) => r.cancellationStatus === "confirmed";
const data = [
  { placeCd: 12, races: [race(1, "10:45", { result: { rank1: 1 } }), race(2, "11:10", { result: { rank1: 3 } }), race(3, "15:27")] },
  { placeCd: 2, races: [race(1, "10:45", { result: { rank1: 1 } }), race(2, "11:10", { result: { rank1: 1 } }), race(3, "12:06")] },
  { placeCd: 5, races: [race(1, "10:45", { result: { rank1: 2 } }), race(2, "11:10", { result: { rank1: 1 } })] },
  { placeCd: 3, races: [race(1, "10:45", { cancellationStatus: "confirmed" }), race(2, "11:10", { cancellationStatus: "confirmed" })] },
];

// 並び: 次の締切が早い順（戸田 12:06 → 住之江 15:27）→ 終了（多摩川）→ 中止・順延（江戸川）→ 開催なし（桐生）。☆の保存順（住之江・桐生・戸田・…）に引きずられない
const cards = buildVenueTodayCards(data, [12, 1, 2, 3, 5], "11:30", { isCancelled });
assert.deepEqual(cards.map((c) => [c.venueCode, c.state]), [[2, "open"], [12, "open"], [5, "finished"], [3, "cancelled"], [1, "closed"]]);

// 締切までの分と、節の情報（先頭のレースから）
assert.equal(cards[0].minutesToNext, 36);
assert.equal(cards[0].nextRaceNumber, 3);
assert.equal(cards[0].seriesName, "記念");
assert.equal(cards[0].races.length, 3, "日目の表示は会場の全レースから決める");
assert.equal(buildVenueTodayCards([{ placeCd: 2, races: [{ ...race(1, "10:45", { raceGrade: null, raceTitle: null }), ...{}}, race(2, "12:00")] }], [2], "11:00", { isCancelled })[0].grade, "G1", "先頭のレースに値が無ければ値のあるレースから補う");
assert.equal(cards[2].minutesToNext, null, "開催中でなければ締切までの分は出さない");
assert.equal(minutesUntil("12:06", null), null, "時刻が無ければ出さない");
assert.equal(minutesUntil("11:00", "11:30"), null, "過ぎた締切は出さない");

// イン1着: 結果が確定した（result.rank1 がある）レースだけ数える。住之江は確定2R中1号艇1着1回、戸田は2R中2回
assert.deepEqual(cards.find((c) => c.venueCode === 12).inWin, { wins: 1, total: 2 });
assert.deepEqual(cards.find((c) => c.venueCode === 2).inWin, { wins: 2, total: 2 });
assert.deepEqual(inWinsOf([race(1, "10:00"), race(2, "10:30")], isCancelled), { wins: 0, total: 0 }, "結果が届いていなければ数えない");
assert.deepEqual(inWinsOf([race(1, "10:00", { result: { rank1: 1 }, cancellationStatus: "confirmed" })], isCancelled), { wins: 0, total: 0 }, "中止のレースは数えない");

console.log("verify-venue-today-cards: OK");
