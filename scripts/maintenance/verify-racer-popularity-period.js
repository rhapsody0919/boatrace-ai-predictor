// 「人気と実際の勝ち数」の期間の境（src/pure/racerPopularityPeriod.js）を守る: 始まりの日とそれより前のレースは対象外、翌日から対象。
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { POPULARITY_FIRST_DATE, hasPopularityPeriod } from "../../src/pure/racerPopularityPeriod.js";

test("始まりの日は締切時の3連単オッズを取り始めた 2026-09-29", () => {
  assert.equal(POPULARITY_FIRST_DATE, "2026-09-29");
});

test("前日までに対象の日があるレースだけ", () => {
  assert.equal(hasPopularityPeriod("2026-09-28"), false);
  assert.equal(hasPopularityPeriod("2026-09-29"), false);
  assert.equal(hasPopularityPeriod("2026-09-30"), true);
  assert.equal(hasPopularityPeriod("2027-01-02"), true);
  assert.equal(hasPopularityPeriod(undefined), false);
  assert.equal(hasPopularityPeriod(""), false);
});
