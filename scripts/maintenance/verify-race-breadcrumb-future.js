// レース詳細のパンくずで、先の日のレースを「過去のレース結果」の下に置かない（本日・過去日は今までどおり）
import assert from "node:assert/strict";
import { getRaceDetailBreadcrumbItems } from "../../src/utils/raceDetailHeading.js";

const t = (key) => key;
const NOW = new Date("2026-09-17T21:00:00+09:00"); // JST の 9/17 の夜
const race = (date) => ({ raceId: `${date}-02-08`, venueCode: 2, raceNo: 8, date });
const names = (items) => items.map((i) => i.name);
const PAST = "raceDetailPage.pastPredictionsBreadcrumb";

// 先の日（明日）: 過去のレース結果を挟まず、日付から
const future = getRaceDetailBreadcrumbItems(t, race("2026-09-18"), false, "ja", NOW);
assert.equal(names(future).includes(PAST), false);
assert.equal(future.length, 4);
assert.equal(future[1].url, "/races/2026-09-18");

// 過去日（昨日）: 今までどおり 過去のレース結果 › 日付
const past = getRaceDetailBreadcrumbItems(t, race("2026-09-16"), false, "ja", NOW);
assert.equal(past[1].name, PAST);
assert.equal(past.length, 5);

// 本日: ホーム › 会場 › NR
const today = getRaceDetailBreadcrumbItems(t, race("2026-09-17"), true, "ja", NOW);
assert.equal(today.length, 3);

// JST の日付の境目: UTC では前の日でも、JST で翌日 0 時を過ぎたら当日の扱い（先の日にしない）
const justAfterMidnight = new Date("2026-09-18T00:05:00+09:00");
const sameDay = getRaceDetailBreadcrumbItems(t, race("2026-09-18"), false, "ja", justAfterMidnight);
assert.equal(names(sameDay).includes(PAST), true);

console.log("OK: レース詳細のパンくずは先の日を過去のレース結果の下に置かない");
