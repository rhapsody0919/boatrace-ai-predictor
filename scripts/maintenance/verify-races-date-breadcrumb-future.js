// 日付の一覧（/races/:date）と会場の一覧（/races/:date/:code）のパンくずで、本日・先の日を「過去のレース結果」の下に置かない（過去日は今までどおり）
import assert from "node:assert/strict";
import { getDateListBreadcrumbItems, getPastVenueBreadcrumbItems } from "../../src/pure/pageHead.js";

const NOW = new Date("2026-09-17T21:00:00+09:00"); // JST の 9/17 の夜
const HOME = "ホーム";
const urls = (items) => items.map((i) => i.url);

// 過去日: ホーム › 過去のレース結果 › 日付（› 会場）
assert.deepEqual(urls(getDateListBreadcrumbItems(HOME, "2026-09-16", NOW)), ["/", "/races", "/races/2026-09-16"]);
assert.deepEqual(urls(getPastVenueBreadcrumbItems(HOME, "2026-09-16", 2, "戸田", NOW)), [
  "/",
  "/races",
  "/races/2026-09-16",
  "/races/2026-09-16/2",
]);

// 本日・先の日: ホーム › 日付（› 会場）
for (const date of ["2026-09-17", "2026-09-18"]) {
  assert.deepEqual(urls(getDateListBreadcrumbItems(HOME, date, NOW)), ["/", `/races/${date}`]);
  assert.deepEqual(urls(getPastVenueBreadcrumbItems(HOME, date, 2, "戸田", NOW)), ["/", `/races/${date}`, `/races/${date}/2`]);
}

// JST の日付の境目: UTC では 9/17 でも、JST で 9/18 0時を過ぎたら 9/17 は過去日
assert.deepEqual(
  urls(getDateListBreadcrumbItems(HOME, "2026-09-17", new Date("2026-09-18T00:05:00+09:00"))),
  ["/", "/races", "/races/2026-09-17"],
);

console.log("OK: 日付・会場の一覧のパンくずは本日・先の日を過去のレース結果の下に置かない");
