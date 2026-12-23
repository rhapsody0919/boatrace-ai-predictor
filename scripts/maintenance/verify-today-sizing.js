#!/usr/bin/env node
// /my 今日のボードの部品の既定の段（todaySizing）: 最小≦既定≦最大≦H_MAX（16）、測った段（2026-12-23、1440px・幅638px）を守る
import assert from "node:assert/strict";
import { todaySizing } from "../../src/pure/todaySizing.js";
const H_MAX = 16; // src/pure/layoutPos.js の H_MAX（格子の段の上限）。ここでは todaySizing.js の振る舞いだけを見るので import しない
const CARDS = ["my.upcomingDeadline", "my.todayInCaution", "my.gradeRacesToday", "my.favoriteRuns", "my.formRanking", "my.venuesToday", "my.favoriteVenuesToday", "my.venueTrendToday", "my.digestNige", "my.digestMakuri", "my.digestNigashi", "my.suijinsai", "my.aiOuterAlert", "my.aiRookie", "racer.courseStats", "racer.rank", "racer.meetStanding", "racer.periodTrend", "racer.recentRuns", "racer.form", "racer.news", "venue.courseFirstRate", "venue.technique", "venue.wind", "venue.meetMotors", "venue.meet"];

for (const card of CARDS) {
  const s = todaySizing(card);
  assert.ok(s.minH <= s.defH && s.defH <= s.maxH && s.maxH <= H_MAX, `${card}: 最小${s.minH}・既定${s.defH}・最大${s.maxH} が 最小≦既定≦最大≦${H_MAX} を満たさない`);
  assert.ok(s.minW <= s.maxW, `${card}: 幅の最小が最大を超える`);
}
// 測った段（段 = ceil((高さ + 14 + 12) / 52)）。H_MAX を超える物は 16 で止める
const measured = { "my.upcomingDeadline": 11, "my.todayInCaution": 5, "my.formRanking": 9, "my.digestMakuri": 11, "my.digestNigashi": 11, "my.aiOuterAlert": 14, "my.aiRookie": 13, "racer.periodTrend": 11, "venue.courseFirstRate": 9, "venue.technique": 7, "venue.wind": 11 };
for (const [card, rows] of Object.entries(measured)) assert.equal(todaySizing(card).defH, rows, `${card} の既定の段`);
for (const card of ["my.venuesToday", "my.venueTrendToday", "my.digestNige", "racer.courseStats", "racer.rank", "racer.recentRuns"]) assert.equal(todaySizing(card).defH, H_MAX, `${card} は測りが H_MAX 以上なので ${H_MAX}`);
// 測れていない部品（データの無い日の高さしか無い）は従来の8段のまま
for (const card of ["my.gradeRacesToday", "my.favoriteRuns", "my.favoriteVenuesToday", "my.suijinsai", "racer.meetStanding", "racer.news", "racer.form", "venue.meetMotors", "venue.meet"]) assert.equal(todaySizing(card).defH, 8, `${card} は未検証なので従来の8段`);
console.log("verify-today-sizing: OK");
