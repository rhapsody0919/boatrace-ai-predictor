#!/usr/bin/env node
/**
 * お気に入り選手の出走の成績の一言は、トップ・/my とも30走未満も率を走数つきで出し、30走未満を灰の字にする（spec §2、オーナー 2026-11-24）。
 *
 *   node scripts/maintenance/verify-my-favorite-min-runs.js
 */
import assert from "node:assert/strict";

const { statLineOf, isSmallSampleStat } = await import("../../src/pure/favoriteRuns.js");

const small = { n: 12, top2Rate: 0.25 };
assert.deepEqual(statLineOf(small), { kind: "rate", n: 12, ratePct: "25.0" }, "30走未満の率を出していない");
assert.deepEqual(statLineOf({ n: 1, top2Rate: 1 }), { kind: "rate", n: 1, ratePct: "100.0" }, "1走の率を出していない");
assert.deepEqual(statLineOf({ n: 30, top2Rate: 0.5 }), { kind: "rate", n: 30, ratePct: "50.0" }, "30走ちょうどで率を出していない");
assert.deepEqual(statLineOf({ n: 0, top2Rate: 0.5 }), { kind: "none" }, "走数0で率を出している");
assert.deepEqual(statLineOf(null), { kind: "none" });
assert.deepEqual(statLineOf({ n: 5, top2Rate: NaN }), { kind: "none" }, "率が無いのに率の形にしている");

assert.equal(isSmallSampleStat(statLineOf(small)), true, "30走未満の率を灰の字にしていない");
assert.equal(isSmallSampleStat(statLineOf({ n: 29, top2Rate: 0.5 })), true, "29走の率を灰の字にしていない");
assert.equal(isSmallSampleStat(statLineOf({ n: 30, top2Rate: 0.5 })), false, "30走ちょうどを灰の字にしている");
assert.equal(isSmallSampleStat(statLineOf({ n: 0, top2Rate: 0.5 })), false, "率を出さない行を灰の字にしている");
assert.equal(isSmallSampleStat(null), false);

console.log("OK: verify-my-favorite-min-runs");
