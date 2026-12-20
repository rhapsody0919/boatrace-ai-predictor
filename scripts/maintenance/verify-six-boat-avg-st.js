#!/usr/bin/env node
/**
 * verify-six-boat-avg-st.js - 6艇のコース別成績の行が、想定コースの平均ST（直近3期、ST の付いた走で重みを付けた平均）を持ち、
 * 当地の行は持たない（null）ことを守る。/my の枠別・コース別の平均ST の部品が読む値（src/pure/sixBoatCourseStats.js）。
 */
import assert from "node:assert/strict";
import { buildSixBoatCourseRows, buildSixBoatLocalRows } from "../../src/pure/sixBoatCourseStats.js";

const players = [1, 2, 3, 4, 5, 6].map((n) => ({ number: n, racerId: 1000 + n }));
// 1コースは 40走中 F が2・欠場系が0 → ST の付いた走は38。平均ST 0.16
const period = {
  period_year: 2026, period_no: 2, calc_from: "2025-11-01", calc_to: "2026-04-30", starts: 100,
  c1_entries: 40, c1_p1: 20, c1_f: 2, c1_avg_st: 0.16,
  c2_entries: 5, c2_p1: 1, c2_avg_st: 0.15,
};
const rows = buildSixBoatCourseRows({
  players,
  periodRowsByRacer: { 1001: [period], 1002: [period], 1003: [], 1004: [], 1005: [], 1006: [] },
  raceDate: "2026-12-15",
  baseline: null,
});
assert.equal(rows[0].avgSt, 0.16, "1号艇の1コースは平均ST を持つ");
assert.equal(rows[1].avgSt, 0.15, "10走未満も率と同じく出す（灰の字で走数つき。オーナー 12/20）");
assert.equal(rows[2].avgSt, null, "期別成績が無い艇は null");

const local = buildSixBoatLocalRows({
  players, scopedByRacer: { 1001: [] }, venueCode: 20, now: new Date("2026-12-15T12:00:00+09:00"), baseline: null,
});
assert.ok(local.every((r) => r.avgSt === null), "当地の行は平均ST を持たない（当社データの履歴から出さない）");
console.log("verify-six-boat-avg-st: OK");
