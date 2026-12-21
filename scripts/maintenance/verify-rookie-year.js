#!/usr/bin/env node
// 新人の札（src/pure/rookieYear.js）: 最新の期とその1つ前は1年目、2〜3期前は2年目、4期以上前・期なし・形違い・最新より新しい期は札なしになること
import assert from "node:assert/strict";
import { latestRegistrationPeriod, parseRegistrationPeriod, rookieYearOf } from "../../src/pure/rookieYear.js";

const LATEST = 140;
const cases = [
  ["140期", 1], // 最新の期
  ["139期", 1], // 1期前
  ["138期", 2], // 2期前
  ["137期", 2], // 3期前
  ["136期", null], // 4期前
  ["43期", null], // ベテラン
  [null, null], // プロフィールに期が無い
  [undefined, null],
  ["", null],
  ["新人", null], // 形違い
  ["141期", null], // 最新より新しい（最大値が古いまま）は出さない
];
for (const [period, want] of cases) {
  assert.equal(rookieYearOf(period, LATEST), want, `${String(period)} / ${LATEST}`);
}
assert.equal(rookieYearOf("140期", null), null, "最新の期が分からないときは札を出さない");

assert.equal(parseRegistrationPeriod(" 81期 "), 81);
assert.equal(parseRegistrationPeriod("81"), null);
assert.equal(latestRegistrationPeriod(["43期", "140期", null, "x", "139期"]), 140);
assert.equal(latestRegistrationPeriod([null, "x"]), null);
assert.equal(latestRegistrationPeriod([]), null);

console.log(`verify-rookie-year: OK（${cases.length + 1 + 5} 件）`);
