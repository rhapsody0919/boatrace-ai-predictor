/**
 * verify-racer-rank-view.js — 選手ページの全国順位の画面用の組み立て（buildRankView）が、順位・同率・足切り・位置を正しく返すことの確認。
 *
 * 確かめること: 値の大きい順の指標（勝率）と小さい順の指標（平均ST）で、良い側が 1（右）になる。同率は同じ順位で人数を返す。
 * 足切りの線に届かない選手は null。本人の位置は帯（順位の幅）の中にある。同じ入力は同じ結果（種が固定）
 */
import assert from "node:assert/strict";
import { buildRankView, DIST_BINS } from "../../src/pure/racerRankView.js";

const row = (id, over = {}) => ({
  racer_id: id, win_rate: "5.00", first_count: 20, second_count: 20, starts: 100,
  avg_st: "0.16", c1_entries: 30, c1_p1: 15, ...over,
});
// 1〜500 番の選手: 勝率 3.00〜7.99、平均ST 0.10〜0.20
const rows = Array.from({ length: 500 }, (_, i) =>
  row(i + 1, { win_rate: (3 + i / 100).toFixed(2), avg_st: (0.1 + (i % 11) / 100).toFixed(2) }),
);

// 勝率: 最も高い人が1位、位置は右端寄り
const top = buildRankView("winRate", rows, 500, { iterations: 100 });
assert.equal(top.rank, 1);
assert.equal(top.of, 500);
assert.ok(top.dot > 0.95, "良い側が右（1）");
assert.equal(top.bars.length, DIST_BINS);
assert.ok(top.interval.low <= top.rank && top.rank <= top.interval.high, "幅は今の順位を含む（1位でも）");
// 刻みが粗い平均ST（0.01刻み・11通り）は刻みごとの棒（11本）で、空の棒が無い
assert.equal(buildRankView("avgSt", rows, 1, { iterations: 30 }).bars.length, 11);
assert.ok(buildRankView("avgSt", rows, 1, { iterations: 30 }).bars.every((b) => b > 0));
assert.ok(Math.max(...top.bars) === 1 && Math.min(...top.bars) >= 0);
const low = buildRankView("winRate", rows, 1, { iterations: 100 });
assert.equal(low.rank, 500);
assert.ok(low.dot < 0.05, "悪い側が左（0）");

// 平均ST は小さいほど良い: 最も小さい値の人（i%11===0）が右、同率になる
const fast = buildRankView("avgSt", rows, 1, { iterations: 100 });
assert.ok(fast.dot > 0.95, "小さい値が右");
assert.ok(fast.tied > 1, "同じ値は同率");
assert.equal(fast.rank, 1);

// 帯は本人の位置を含み、0〜1 に収まる
const mid = buildRankView("winRate", rows, 250, { iterations: 200 });
assert.ok(mid.band.left <= mid.dot + 1e-9 && mid.dot <= mid.band.left + mid.band.width + 1e-9, "帯が本人を含む");
assert.ok(mid.band.left >= 0 && mid.band.left + mid.band.width <= 1 + 1e-9);
assert.ok(mid.interval.low <= mid.rank && mid.rank <= mid.interval.high);

// 足切り: 出走29走は勝率の順位に入らない・母数にも入らない。1コース9走は対象外
const small = [...rows, row(900, { starts: 29, c1_entries: 9 })];
assert.equal(buildRankView("winRate", small, 900, { iterations: 50 }), null);
assert.equal(buildRankView("course1Win", small, 900, { iterations: 50 }), null);
assert.equal(buildRankView("winRate", small, 1, { iterations: 50 }).of, 500, "足切りの選手は母数に入らない");
assert.equal(buildRankView("winRate", rows, 99999, { iterations: 50 }), null, "行が無い選手は null");

// 画面に出す値で順位を付ける: 2連対率は公式の列（2桁で四捨五入→1桁で切り捨て。25+19÷98=44.898% は公式 44.9）、
// 1コースの1着率は1桁に切り捨てた値（16÷23=69.565% は 69.5%）。どちらも表示と順位の値が同じ
const shown = [...rows, row(901, { first_count: 25, second_count: 19, starts: 98, top2_rate: "44.9", c1_entries: 23, c1_p1: 16 })];
assert.equal(buildRankView("top2Rate", shown, 901, { iterations: 30 }).value, 0.449);
assert.equal(buildRankView("course1Win", shown, 901, { iterations: 30 }).value, 0.695);

// 同じ入力は同じ結果
assert.deepEqual(buildRankView("top2Rate", rows, 77, { iterations: 80 }), buildRankView("top2Rate", rows, 77, { iterations: 80 }));
console.log("verify-racer-rank-view: OK");
