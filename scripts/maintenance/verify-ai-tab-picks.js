#!/usr/bin/env node
/**
 * AI予想タブの朝の見込みの当たりの日ごとの件数（src/pure/aiTabPicks.js、outer_alert_daily.picks）の数え方を、手で数えた小さな例で守る。
 * DB・ネットワークは使わない（純粋関数を直に呼ぶ）。
 *
 * 確かめること:
 *   - 本命（p_win 最大、同じ値は艇番の小さい方）と1号艇の 1着・2着以内・3着以内の件数
 *   - 2連単・3連単の「実際の並びが見込みの何位か」（p_trifecta を3着で足し合わせた順・辞書順の同点）の件数。11位以下は数えない
 *   - 帯: 見込みを整数%に丸めて5%刻み（0.5→10、0.049→1、0.024→0、1.0→19）。n は艇数、hit は実際に入った艇数
 *   - 足し合わせ（sumPicks）は項目ごとの和。1〜3着がそろわないレース・不正な見込みは RangeError（黙って0にしない）
 */
import assert from "node:assert/strict";
import { TRIFECTA_ORDER, trifectaIndex } from "../../src/pure/outerAlertTrifecta.js";
import { binOf, emptyPicks, picksOfDay, sumPicks } from "../../src/pure/aiTabPicks.js";

// 帯
assert.equal(binOf(0), 0);
assert.equal(binOf(0.024), 0);
assert.equal(binOf(0.025), 0, "2.5% は丸めて3% → 帯0（0〜4%）");
assert.equal(binOf(0.045), 1, "4.5% は丸めて5% → 帯1");
assert.equal(binOf(0.049), 1);
assert.equal(binOf(0.05), 1);
assert.equal(binOf(0.0999), 2, "9.99% は丸めて10% → 帯2");
assert.equal(binOf(0.5), 10);
assert.equal(binOf(0.999), 19);
assert.equal(binOf(1), 19);
assert.throws(() => binOf(1.01), RangeError);
assert.throws(() => binOf(-0.1), RangeError);
assert.throws(() => binOf(NaN), RangeError);

// 例1: 本命は1号艇（p_win 最大）。実際は 2-1-3-4-5-6（本命は2着）。見込みの1位の組は 2-1（2-1-x の4つに 0.2 ずつ）
const p1 = TRIFECTA_ORDER.map(() => 0.0004);
for (const k of [3, 4, 5, 6]) p1[trifectaIndex(2, 1, k)] = 0.2;
p1[trifectaIndex(2, 1, 3)] = 0.3; // 3連単の1位は 2-1-3
const pred1 = {
  p_win: [0.5, 0.2, 0.1, 0.1, 0.05, 0.05],
  p_top2: [0.7, 0.5, 0.3, 0.3, 0.1, 0.1],
  p_top3: [0.9, 0.8, 0.6, 0.5, 0.15, 0.05],
  p_trifecta: p1,
};
const r1 = { finishOrder: [2, 1, 3, 4, 5, 6], prediction: pred1 };
const d1 = picksOfDay([r1]);
assert.equal(d1.n, 1);
assert.deepEqual(d1.fav, { win: 0, top2: 1, top3: 1 });
assert.deepEqual(d1.b1, { win: 0, top2: 1, top3: 1 }, "本命が1号艇なので同じ");
assert.deepEqual(d1.exacta_rank, [1, 0, 0, 0, 0, 0, 0, 0, 0, 0], "実際の 2-1 は2連単の見込み1位");
assert.deepEqual(d1.trifecta_rank, [1, 0, 0, 0, 0, 0, 0, 0, 0, 0], "実際の 2-1-3 は3連単の見込み1位");
// 帯: p_win [0.5→10, 0.2→4, 0.1→2, 0.1→2, 0.05→1, 0.05→1]、着は 2,1,3,4,5,6 位（艇1は2着・艇2は1着）
assert.deepEqual(d1.bins.win.n.map((x, i) => (x ? [i, x] : null)).filter(Boolean), [[1, 2], [2, 2], [4, 1], [10, 1]]);
assert.deepEqual(d1.bins.win.hit.map((x, i) => (x ? [i, x] : null)).filter(Boolean), [[4, 1]], "1着は艇2（見込み0.2→帯4）だけ");
assert.deepEqual(d1.bins.top2.hit.map((x, i) => (x ? [i, x] : null)).filter(Boolean), [[10, 1], [14, 1]], "2着以内は艇2（0.5→10）と艇1（0.7→14）")
assert.equal(d1.bins.top3.hit.reduce((s, x) => s + x, 0), 3, "3着以内は3艇");
for (const k of ["win", "top2", "top3"]) assert.equal(d1.bins[k].n.reduce((s, x) => s + x, 0), 6, `${k} の n は6艇`);

// 例2: 本命は同点なら艇番の小さい方。実際は 1-2-3（本命が1着）。見込みは全部同じ → 実際の並びは辞書順の1位
const flat = {
  p_win: [0.3, 0.3, 0.1, 0.1, 0.1, 0.1],
  p_top2: [0.4, 0.4, 0.3, 0.3, 0.3, 0.3],
  p_top3: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
  p_trifecta: TRIFECTA_ORDER.map(() => 1 / 120),
};
const d2 = picksOfDay([{ finishOrder: [1, 2, 3, 4, 5, 6], prediction: flat }]);
assert.deepEqual(d2.fav, { win: 1, top2: 1, top3: 1 });
assert.deepEqual(d2.exacta_rank, [1, 0, 0, 0, 0, 0, 0, 0, 0, 0], "同じ値は辞書順で 1-2 が1位");
assert.deepEqual(d2.trifecta_rank, [1, 0, 0, 0, 0, 0, 0, 0, 0, 0], "同じ値は辞書順で 1-2-3 が1位");

// 例3: 実際の並びが見込みの11位以下なら順位には数えない（n だけ増える）
const d3 = picksOfDay([{ finishOrder: [6, 5, 4, 3, 2, 1], prediction: flat }]);
assert.equal(d3.n, 1);
assert.equal(d3.exacta_rank.reduce((s, x) => s + x, 0), 0);
assert.equal(d3.trifecta_rank.reduce((s, x) => s + x, 0), 0);
assert.deepEqual(d3.fav, { win: 0, top2: 0, top3: 0 });
assert.deepEqual(d3.b1, { win: 0, top2: 0, top3: 0 });

// 足し合わせ
const sum = sumPicks([d1, d2, d3]);
assert.equal(sum.n, 3);
assert.deepEqual(sum.fav, { win: 1, top2: 2, top3: 2 });
assert.deepEqual(sum.b1, { win: 1, top2: 2, top3: 2 });
assert.equal(sum.exacta_rank[0], 2);
assert.equal(sum.bins.win.n.reduce((s, x) => s + x, 0), 18);
assert.deepEqual(sumPicks([]), emptyPicks());

// 数えられない入力は黙って0にしない
assert.throws(() => picksOfDay([{ finishOrder: [1, 2, null, 4, 5, 6], prediction: flat }]), RangeError);
assert.throws(() => picksOfDay([{ finishOrder: [1, 2, 3, 4, 5, 6], prediction: { ...flat, p_win: [0.5] } }]), RangeError);
assert.throws(() => picksOfDay([{ finishOrder: [1, 2, 3, 4, 5, 6], prediction: { ...flat, p_top3: [0.5, 0.5, 0.5, 0.5, 0.5, 1.5] } }]), RangeError);
assert.throws(() => picksOfDay([{ finishOrder: [1, 2, 3, 4, 5, 6], prediction: { ...flat, p_trifecta: [0.5] } }]), RangeError);

// 固定の組・版・帯の見込みの合計
const dm = picksOfDay([{ finishOrder: [1, 2, 3, 4, 5, 6], prediction: { ...flat, model_version: "v1" } }, { finishOrder: [1, 3, 2, 4, 5, 6], prediction: { ...flat, model_version: "v2" } }]);
assert.deepEqual(dm.fixed, { exacta12: 1, trifecta123: 1 });
assert.deepEqual(dm.mv, { v1: 1, v2: 1 });
assert.ok(Math.abs(dm.bins.win.psum[binOf(0.3)] - 0.3 * 4) < 1e-9, "p_win 0.3 の艇は2レース×2艇");
assert.deepEqual(sumPicks([dm, dm]).mv, { v1: 2, v2: 2 });
assert.equal(sumPicks([dm, dm]).fixed.exacta12, 2);

console.log("verify-ai-tab-picks: すべて通った");
