// 先の日の日付・会場の一覧の title・description は「結果・配当」と言わず出走表と言う（本日・過去日は今の文のまま。「競艇」の行を増やさない）
import assert from "node:assert/strict";
import {
  getDatedVenuePageMeta,
  getFutureDateListMeta,
  getPastVenuePageMeta,
  isFutureRaceDate,
  pastVenuePageHead,
} from "../../src/pure/pageHead.js";

const NOW = new Date("2026-09-17T21:00:00+09:00"); // JST の 9/17 の夜

// 先の日だけが先の日（本日・過去日は違う。JST の日付の境目も見る）
assert.equal(isFutureRaceDate("2026-09-18", NOW), true);
assert.equal(isFutureRaceDate("2026-09-17", NOW), false);
assert.equal(isFutureRaceDate("2026-09-16", NOW), false);
assert.equal(isFutureRaceDate("2026-09-18", new Date("2026-09-18T00:05:00+09:00")), false);

// 会場の一覧: 先の日は出走表、本日・過去日は今の結果・配当の文と同じ
const future = getDatedVenuePageMeta("戸田", "2026-09-18", 2, NOW);
assert.equal(future.title, "ボートレース戸田の出走表 2026年9月18日(金)のレース一覧・AIデータ分析 - 龍神レーダー");
assert.doesNotMatch(future.title + future.description, /結果|配当|競艇/);
assert.equal(future.canonical, "https://www.boat-ai.jp/races/2026-09-18/2");
for (const date of ["2026-09-17", "2026-09-16"]) {
  assert.deepEqual(getDatedVenuePageMeta("戸田", date, 2, NOW), getPastVenuePageMeta("戸田", date, 2));
}

// 生の head も同じ判定（先の日は出走表の title、パンくずに過去のレース結果を挟まない）
const head = pastVenuePageHead({ date: "2026-09-18", venueCode: 2, venueName: "戸田", homeName: "ホーム", now: NOW });
assert.equal(head.title, future.title);
assert.doesNotMatch(JSON.stringify(head.jsonLd), /過去のレース結果/);

// 日付の一覧: 先の日の文
const list = getFutureDateListMeta("2026-09-18");
assert.equal(list.title, "2026年9月18日(金)のボートレース出走表｜全場のレース一覧・AIデータ分析 - 龍神レーダー");
assert.doesNotMatch(list.title + list.description, /結果|配当|競艇/);

console.log("OK: 先の日の日付・会場の一覧の title は出走表と言う");
