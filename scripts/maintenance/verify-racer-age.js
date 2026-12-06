#!/usr/bin/env node
// 選手の満年齢（src/pure/racerAge.js の racerAgeOn）が誕生日の当日に増え、前日は増えず、欠け・形違いは null になること
import assert from "node:assert/strict";
import { racerAgeOn } from "../../src/pure/racerAge.js";

const cases = [
  ["1980-12-06", "2026-12-06", 46], // 誕生日の当日に増える
  ["1980-12-07", "2026-12-06", 45], // 前日は増えない
  ["1980-01-31", "2026-02-01", 46], // 月をまたぐ
  ["2000-02-29", "2026-02-28", 25], // うるう日生まれは 3/1 で増える
  ["2000-02-29", "2026-03-01", 26],
  [null, "2026-12-06", null],
  ["1980-12-06", undefined, null],
  ["1980/12/06", "2026-12-06", null],
  ["2030-01-01", "2026-12-06", null], // 未来の生年月日
];

for (const [birth, today, want] of cases) {
  assert.equal(racerAgeOn(birth, today), want, `${birth} / ${today}`);
}
console.log(`verify-racer-age: OK（${cases.length} 件）`);
