#!/usr/bin/env node
/**
 * 選手ページのレース一覧で、ページの境で割れた節の「続きの向き」（前のページから続く・次のページへ続く・前後の両方）を正しく返すこと。
 * 5ページ目の頭の節に「続きは次のページ」と出し、読む人を逆向きのページへ送った（2026-12-18、案Aの審査）。
 * 行は新しい順。手で並べた3ページ分の行から、各ページの節の hasPrev・hasNext・meetTotal を比べる。src の本文は読まず、import して呼んだ値で見る。DB 接続は不要。
 */
import assert from "node:assert/strict";
import { summarizeMeets } from "../../src/pure/runMeetSummary.js";

const row = (day, no, venueCode, raceTitle) => ({
  raceId: `2026-11-${day}-${venueCode}-${no}`,
  venueCode,
  raceTitle,
  finishRank: 1,
  startTiming: 0.12,
  isFlying: false,
  absent: false,
  finishMark: null,
});
// 新しい順: 節B（桐生、4走）→ 節A（戸田、4走）。節Aは2ページ目をまたぐ
const all = [
  ...[28, 27, 26, 25].map((d, i) => row(String(d), `0${i + 1}`, "01", "B杯")),
  ...[24, 23, 22, 21].map((d, i) => row(String(d), `0${i + 1}`, "02", "A杯")),
];
const page = (from, to) => all.slice(from, to);

const flags = (p) => summarizeMeets(p, all).groups.map((g) => [g.hasPrev, g.hasNext, g.meetTotal]);
// 1ページ目（6走）: 節B 全部、節A の最初の2走 → 節Aは次へ続く
assert.deepEqual(flags(page(0, 6)), [[false, false, 4], [false, true, 4]]);
// 2ページ目（2走ずつ後ろ）: 節A の後ろ2走 → 前から続く
assert.deepEqual(flags(page(6, 8)), [[true, false, 4]]);
// 真ん中のページ（節Aの中の2走だけ）: 前後の両方
assert.deepEqual(flags(page(5, 7)), [[true, true, 4]]);
// 節全体が1ページに入るときはどちらも false
assert.deepEqual(flags(page(0, 4)), [[false, false, 4]]);
console.log("OK verify-run-meet-summary-continue");
