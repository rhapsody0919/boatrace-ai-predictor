#!/usr/bin/env node
/**
 * verify-nige-win-rate.js - データ出走表の逃げ率の下に添える1着率が、逃げ率と同じ走（同じコースの走）から数え、逃げ率を下回らないことを守る。
 * 純関数 src/pure/nigashiStats.js の wins・winPct を照らす（オーナー 2026-12-15 案C）。
 */
import assert from "node:assert/strict";
import { buildCourseWinRate, buildNigashiBreakdown } from "../../src/pure/nigashiStats.js";

const now = new Date("2026-11-20T03:00:00Z");
const run = (o) => ({
  date: "2026-10-01",
  venueCode: 5,
  raceGrade: "一般",
  boatNumber: 1,
  actualCourse: 1,
  rank1: 1,
  winningTechnique: "逃げ",
  ...o,
});

const records = [
  run({}), // 1コース・逃げで1着
  run({ winningTechnique: "差し" }), // 1コース・差しで1着
  run({ rank1: 2, rank2: 1, winningTechnique: "差し" }), // 1コース・2着（勝ったのは別の艇）
  run({ rank1: 3, rank2: 4, rank3: 1, winningTechnique: "まくり" }), // 1コース・3着
  run({ actualCourse: 2, boatNumber: 2, rank1: 2 }), // 2コースの走は1コースの数に入れない
];

const b = buildNigashiBreakdown(records, 1, { now });
const w = buildCourseWinRate(records, 1, { now });
assert.equal(w.n, b.n, "逃げ率と同じ走（1コースの4走）から数える");
assert.equal(b.count, 1, "決まり手が逃げの走");
assert.equal(w.wins, 2, "自艇が1着の走");
assert.equal(w.pct, 50);

// 逃げで1着の走は1着の走に含まれるので、自艇が勝った逃げの数は1着の数以下
const own = records.filter((r) => r.rank1 === r.boatNumber);
assert.ok(
  buildNigashiBreakdown(own, 1, { now }).count <= buildCourseWinRate(own, 1, { now }).wins,
  "自艇が勝った走では、逃げの数は1着の数を超えない",
);

assert.equal(buildCourseWinRate([], 1, { now }).pct, null, "走が無ければ率は出さない");
console.log("OK: 逃げ率の下の1着率は、同じコースの走から数える");
