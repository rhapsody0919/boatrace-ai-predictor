#!/usr/bin/env node
/**
 * /accuracy のイン崩れ注意度の実績の値（1着率・イン飛び＝3着外・着順の内訳・既定の期間）が、元の件数から計算され、壊れた集計を出さないことを守る。
 * 純関数 src/pure/inCautionMetrics.js を照らす（オーナー 2026-11-30。元は夜の in_caution_bands.py の {n, nonWin, second, third, out3}）。
 */
import assert from "node:assert/strict";
import {
  defaultTab,
  hasOut3,
  metricCount,
  metricInterval,
  metricRate,
  placeBreakdown,
} from "../../src/pure/inCautionMetrics.js";

const s = { n: 100, nonWin: 66, second: 20, third: 13, out3: 33 };

// 1着率は n − 1着を逃した数から、イン飛びは out3 から（丸めた割合から出し直さない）
assert.equal(metricCount(s, "win"), 34);
assert.equal(metricRate(s, "win", 30), 0.34);
assert.equal(metricRate(s, "out3", 30), 0.33);
// 30件未満・値の無い古い版は割合を出さない（0% にしない）
assert.equal(metricRate({ ...s, n: 29 }, "win", 30), null);
assert.equal(metricRate({ n: 100, nonWin: 66 }, "out3", 30), null);
assert.equal(metricRate(null, "win", 30), null);
// ぶれ幅は割合を出すときだけ、割合を挟む
const [lo, hi] = metricInterval(s, "out3", 30);
assert.ok(lo < 0.33 && 0.33 < hi);
assert.equal(metricInterval({ ...s, n: 10 }, "out3", 30), null);

// 着順の内訳: 1着・2着・3着・イン飛びで合計1
assert.deepEqual(placeBreakdown(s, 30), [0.34, 0.2, 0.13, 0.33]);
// 2着・3着が無い集計、4つの和が n と合わない集計は出さない
assert.equal(placeBreakdown({ n: 100, nonWin: 66, out3: 33 }, 30), null);
assert.equal(placeBreakdown({ ...s, third: 14 }, 30), null);
assert.equal(placeBreakdown({ ...s, n: 20, nonWin: 13, second: 4, third: 3, out3: 6 }, 30), null);

assert.equal(hasOut3({ base: s }), true);
assert.equal(hasOut3({ base: { n: 1, nonWin: 0 } }), false);

// 既定の期間: 公開後の3区分が minN にそろうまでは公開前の検証
const lv = (h, m, l) => ({ byLevel: { high: { n: h }, mid: { n: m }, low: { n: l } } });
assert.equal(defaultTab(lv(29, 250, 120), lv(1, 1, 1), 30), "pre");
assert.equal(defaultTab(lv(30, 250, 120), lv(1, 1, 1), 30), "post");
assert.equal(defaultTab(lv(5, 5, 5), null, 30), "post");
assert.equal(defaultTab(null, lv(1, 1, 1), 30), "pre");
assert.equal(defaultTab(null, null, 30), null);

console.log("verify-in-caution-metrics: OK");
