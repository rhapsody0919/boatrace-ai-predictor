#!/usr/bin/env node
/**
 * 選手ページのレース一覧の「節ごとの要約」が、表の行から決めた数え方（走数・1着・3着内・平均着順・平均ST・着順の並び）で数えること。
 *
 * 数え方: 欠場も走数に入れ（同じ画面の既存の札の母数にそろえる）別にも数える／F・転覆・失格・順位不明は3着内に入れず平均着順から外す（外した数を出す）／
 * 平均ST は F・出遅れ（記号 L）・欠場を外す（既存の平均STと同じ）。節の区切りは表と同じ groupRunsByMeet。手で数えた値と比べる。src の本文は読まず、import して呼んだ値で見る。DB 接続は不要。
 */
import assert from "node:assert/strict";
import { runStats, finishSequence, summarizeMeets } from "../../src/pure/runMeetSummary.js";

const row = (day, no, o = {}) => ({
  raceId: `2026-11-${day}-12-${no}`,
  venueCode: 12,
  raceTitle: "A杯",
  finishRank: null,
  startTiming: 0.12,
  isFlying: false,
  absent: false,
  finishMark: null,
  ...o,
});

// 新しい順の1節: 1着・2着・5着・F（着順なし・ST は F）・欠場・順位不明（4〜6着のどれか）・3着
const meet1 = [
  row("29", "01", { finishRank: 1, startTiming: 0.1 }),
  row("28", "02", { finishRank: 2, startTiming: 0.2 }),
  row("27", "03", { finishRank: 5, startTiming: 0.15 }),
  row("27", "04", { finishMark: "F", isFlying: true, startTiming: 0.03 }),
  row("26", "05", { absent: true, finishMark: "欠", startTiming: null }),
  row("26", "06", { startTiming: 0.18 }),
  row("26", "07", { finishRank: 3, startTiming: 0.1 }),
  // 出遅れ（記号 L）は ST に 1.99 が残る。平均STに入れない。古い F（記号が無く isFlying だけ）は並びで「F」
  row("25", "08", { finishMark: "L", startTiming: 1.99 }),
  row("25", "09", { isFlying: true, startTiming: 0.04 }),
];
const s = runStats(meet1);
assert.equal(s.n, 9, "欠場も走数に入れる（既存の札の n と同じ）");
assert.equal(s.absent, 1);
assert.equal(s.win, 1);
assert.equal(s.top3, 3, "1・2・3着。F・順位不明は3着内に入れない");
assert.equal(s.top3Rate, 3 / 9);
assert.equal(s.ranked, 4);
assert.equal(s.rankedOut, 5, "欠場・F・順位不明・L・古い F を平均着順から外した数");
assert.equal(s.avgFinish, (1 + 2 + 5 + 3) / 4);
assert.equal(s.stN, 5, "F・L・欠場を平均STから外す");
assert.ok(Math.abs(s.avgSt - (0.1 + 0.2 + 0.15 + 0.18 + 0.1) / 5) < 1e-12);
assert.deepEqual(finishSequence(meet1), [1, 2, 5, "F", "欠", "外", 3, "L", "F"]);

// 空は率・平均を null（0 にしない）
const e = runStats([]);
assert.deepEqual([e.n, e.winRate, e.avgFinish, e.avgSt], [0, null, null, null]);

// 節の区切り: 別会場・別のレース名・3日以上あいた行は別の節。比べる相手は渡した全部の行
const other = [row("20", "01", { venueCode: 3, raceTitle: "B杯", finishRank: 1 })];
const later = [row("10", "01", { finishRank: 4 })];
const sum = summarizeMeets([...meet1, ...other, ...later], [...meet1, ...other, ...later]);
assert.equal(sum.groups.length, 3, "A杯（29〜26日）・B杯（20日）・A杯（10日）");
assert.deepEqual(sum.groups.map((g) => g.stats.n), [9, 1, 1]);
assert.equal(sum.base.n, 11);
assert.equal(sum.base.win, 2);
// ページの境で節が割れる: 1ページ目に節の一部だけ出ているとき、meetTotal は節の全部の走の数
const all = [...meet1, ...other, ...later];
const page1 = summarizeMeets(meet1.slice(0, 4), all);
assert.equal(page1.groups[0].stats.n, 4, "要約は表に出ている4走分");
assert.equal(page1.groups[0].meetTotal, 9, "節は全9走");
assert.equal(summarizeMeets(other, all).groups[0].meetTotal, 1);
console.log("verify-run-meet-summary: ok");
