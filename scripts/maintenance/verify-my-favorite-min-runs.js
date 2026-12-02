#!/usr/bin/env node
/**
 * お気に入り選手の出走の成績の一言で、/my は30走未満も率を走数つきで出し、トップは30未満を走数だけにする（spec §2、オーナー 2026-11-24）。
 *
 *   node scripts/maintenance/verify-my-favorite-min-runs.js
 */
import assert from "node:assert/strict";

const { statLineOf } = await import("../../src/pure/favoriteRuns.js");

const small = { n: 12, top2Rate: 0.25 };
assert.deepEqual(statLineOf(small), { kind: "count", n: 12 }, "トップ（既定）で30走未満に率を出している");
assert.deepEqual(statLineOf(small, 30), { kind: "count", n: 12 });
assert.deepEqual(statLineOf(small, 1), { kind: "rate", n: 12, ratePct: "25.0" }, "/my で30走未満の率を出していない");
assert.deepEqual(statLineOf({ n: 30, top2Rate: 0.5 }), { kind: "rate", n: 30, ratePct: "50.0" }, "30走ちょうどで率を出していない");
assert.deepEqual(statLineOf({ n: 0, top2Rate: 0.5 }, 1), { kind: "none" }, "走数0で率を出している");
assert.deepEqual(statLineOf(null, 1), { kind: "none" });
assert.deepEqual(statLineOf({ n: 5, top2Rate: NaN }, 1), { kind: "none" }, "率が無いのに率の形にしている");

console.log("OK: verify-my-favorite-min-runs");
