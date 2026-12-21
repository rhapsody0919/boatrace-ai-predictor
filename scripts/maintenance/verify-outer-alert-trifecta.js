#!/usr/bin/env node
/**
 * AI予想タブの3連単120通り（src/pure/outerAlertTrifecta.js）が、p_trifecta の辞書順（DB の添字1＝1-2-3 … 120＝6-5-4）どおりに1着・2着の6×6と3着の見込みを出すことを守る。
 * DB・ネットワークは使わない（純粋関数を直に呼ぶ）。
 *
 * 確かめること:
 *   - 並びは辞書順の120通り。先頭 1-2-3・2番目 1-2-4・7番目 1-3-2・末尾 6-5-4。同じ艇の組は無い
 *   - 6×6 は3着を足した値。対角は null、全部を足すと1、行の和は1着の見込み
 *   - 3着の見込みは、その1着・2着の組の中での割合（和は1、高い順）。組の見込みが0なら null
 *   - 高い順の一覧は値の高い順、同じ値は辞書順
 *   - 長さが120でない・負の値・数でない値は RangeError（「0件」にしない）。組の範囲の外も RangeError
 */
import assert from "node:assert/strict";
import { TRIFECTA_ORDER, firstSecondMatrix, rankedTrifecta, thirdGiven, trifectaIndex } from "../../src/pure/outerAlertTrifecta.js";

assert.equal(TRIFECTA_ORDER.length, 120);
assert.deepEqual(TRIFECTA_ORDER[0], [1, 2, 3]);
assert.deepEqual(TRIFECTA_ORDER[1], [1, 2, 4]);
assert.deepEqual(TRIFECTA_ORDER[4], [1, 3, 2]);
assert.deepEqual(TRIFECTA_ORDER[119], [6, 5, 4]);
assert.ok(TRIFECTA_ORDER.every(([i, j, k]) => i !== j && j !== k && i !== k));
assert.equal(new Set(TRIFECTA_ORDER.map((c) => c.join("-"))).size, 120);
assert.equal(trifectaIndex(1, 2, 3), 0);
assert.equal(trifectaIndex(6, 5, 4), 119);
assert.throws(() => trifectaIndex(1, 1, 2), RangeError);
assert.throws(() => trifectaIndex(7, 1, 2), RangeError);

// 例: 1着の見込み w、2着・3着は残りの艇で等しく分ける（和は1）
const w = [0.4, 0.2, 0.15, 0.12, 0.08, 0.05];
const p = TRIFECTA_ORDER.map(([i]) => w[i - 1] / 20);
const m = firstSecondMatrix(p);
assert.equal(m[0][0], null);
assert.equal(m[5][5], null);
const total = m.flat().filter((x) => x !== null).reduce((s, x) => s + x, 0);
assert.ok(Math.abs(total - 1) < 1e-12);
m.forEach((row, a) => {
  const rowSum = row.filter((x) => x !== null).reduce((s, x) => s + x, 0);
  assert.ok(Math.abs(rowSum - w[a]) < 1e-12, `行 ${a + 1} の和が1着の見込みと合わない`);
});
assert.ok(Math.abs(m[0][1] - 0.4 / 5) < 1e-12);

// 3着: 1-2 の組で、3号艇だけ重くする
const q = [...p];
q[trifectaIndex(1, 2, 3)] = 0.06;
const t = thirdGiven(q, 1, 2);
assert.deepEqual(t.map((r) => r.boat), [3, 4, 5, 6]);
assert.ok(Math.abs(t.reduce((s, r) => s + r.p, 0) - 1) < 1e-12);
assert.ok(Math.abs(t[0].p - 0.06 / (0.06 + 3 * 0.02)) < 1e-12);
const zero = TRIFECTA_ORDER.map(([i, j]) => (i === 6 && j === 5 ? 0 : 1 / 117));
assert.ok(thirdGiven(zero, 6, 5).every((r) => r.p === null));

// 高い順（同じ値は辞書順）
const r = rankedTrifecta(q);
assert.deepEqual(r[0].combo, [1, 2, 3]);
assert.deepEqual(r[1].combo, [1, 2, 4]); // 0.02 の同じ値の先頭
assert.ok(r.every((x, n) => n === 0 || r[n - 1].p >= x.p));

assert.throws(() => firstSecondMatrix(p.slice(1)), RangeError);
assert.throws(() => firstSecondMatrix([...p.slice(1), -0.1]), RangeError);
assert.throws(() => rankedTrifecta([...p.slice(1), "x"]), RangeError);
assert.throws(() => thirdGiven(null, 1, 2), RangeError);

console.log("verify-outer-alert-trifecta: OK");
