#!/usr/bin/env node
/**
 * 選手ページのレース一覧で、ページの境で切れた節の成績（1着・3着内・平均着順・平均ST と走数）が、表に出ている分ではなく
 * その節の全部の走から数えられること（切れても節の成績が出ない・出ても半端な母数になるのを防ぐ。2026-12-18 取りまとめの決定）。
 * src の本文は読まず、summarizeMeets を import して呼んだ値で見る。DB 接続は不要。
 */
import assert from "node:assert/strict";
import { summarizeMeets } from "../../src/pure/runMeetSummary.js";

const row = (day, no, rank, st) => ({
  raceId: `2026-11-${day}-02-${no}`,
  venueCode: "02",
  raceTitle: "A杯",
  finishRank: rank,
  startTiming: st,
  isFlying: false,
  absent: false,
  finishMark: null,
});
// 新しい順の節（8走）: 1着2回・3着内5回
const meet = [
  row("28", "01", 1, 0.1),
  row("27", "01", 2, 0.12),
  row("26", "01", 4, 0.14),
  row("25", "01", 1, 0.1),
  row("24", "01", 5, 0.16),
  row("23", "01", 3, 0.12),
  row("22", "01", 6, 0.18),
  row("21", "01", 6, 0.12),
];
// 1ページ目に前半の3走、2ページ目に後半の5走が出る
for (const [rows, name] of [[meet.slice(0, 3), "1ページ目"], [meet.slice(3), "2ページ目"]]) {
  const g = summarizeMeets(rows, meet).groups[0];
  assert.equal(g.meetStats.n, 8, `${name}: 母数は節の全走数`);
  assert.equal(g.meetStats.win, 2, `${name}: 1着は節の全部から`);
  assert.equal(g.meetStats.top3, 4, `${name}: 3着内は節の全部から`);
  assert.equal(g.meetStats.avgFinish, 28 / 8, `${name}: 平均着順は節の全部から`);
  assert.equal(g.meetStats.stN, 8, `${name}: 平均STの母数も節の全部`);
  assert.notEqual(g.stats.n, 8, `${name}: stats（表に出ている分）は別に残る`);
}
// 切れていない節は meetStats と stats が同じ
const whole = summarizeMeets(meet, meet).groups[0];
assert.deepEqual(whole.meetStats, whole.stats);
console.log("OK verify-run-meet-summary-whole");
