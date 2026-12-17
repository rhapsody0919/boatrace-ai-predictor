#!/usr/bin/env node
/**
 * AI予想タブの「本命」（6艇の見込みが最大の艇）と「2連単の見込み最大の1組」の選び方（src/pure/outerAlertTrifecta.js の argmaxBoat・topExacta）が、
 * 同じ値のときの決め方（艇番の小さい方・辞書順で先の組）まで固定されていることを守る。画面の太字・初期選択と、日ごとの集計（当たった割合）が同じ定義を使うための土台。
 * DB・ネットワークは使わない（純粋関数を直に呼ぶ）。
 *
 * 確かめること:
 *   - argmaxBoat: 最大の艇番を返す。同じ値は艇番の小さい方。6要素でない・数でない値は RangeError
 *   - topExacta: p_trifecta の1着・2着の合計（3着を足した値）が最大の1組。同じ値は辞書順で先の組（1-2 が最初）
 *   - 3着を足すので、1つの3連単の山より、2連単の合計が大きい組が選ばれる
 */
import assert from "node:assert/strict";
import { TRIFECTA_ORDER, argmaxBoat, topExacta, trifectaIndex } from "../../src/pure/outerAlertTrifecta.js";

// argmaxBoat
assert.equal(argmaxBoat([0.1, 0.5, 0.2, 0.1, 0.05, 0.05]), 2);
assert.equal(argmaxBoat([0.1, 0.1, 0.1, 0.1, 0.1, 0.5]), 6);
assert.equal(argmaxBoat([0.3, 0.3, 0.1, 0.1, 0.1, 0.1]), 1, "同じ値は艇番の小さい方");
assert.equal(argmaxBoat([0.1, 0.2, 0.2, 0.2, 0.2, 0.1]), 2, "同じ値は艇番の小さい方（途中）");
assert.equal(argmaxBoat([0, 0, 0, 0, 0, 0]), 1);
assert.throws(() => argmaxBoat([0.1, 0.2]), RangeError);
assert.throws(() => argmaxBoat([0.1, 0.2, 0.3, 0.4, 0.5, "x"]), RangeError);
assert.throws(() => argmaxBoat([0.1, 0.2, 0.3, 0.4, 0.5, NaN]), RangeError);

// topExacta: 全部同じ値なら辞書順で先の 1-2
const flat = TRIFECTA_ORDER.map(() => 1 / 120);
assert.deepEqual(topExacta(flat), [1, 2]);

// 3着を足した値で選ぶ: 3-1-x を1つだけ大きくしても、1-2 の4つ（1-2-3,1-2-4,1-2-5,1-2-6）の合計が上回る
const p = TRIFECTA_ORDER.map(() => 0.001);
for (const k of [3, 4, 5, 6]) p[trifectaIndex(1, 2, k)] = 0.05;
p[trifectaIndex(3, 1, 2)] = 0.1;
assert.deepEqual(topExacta(p), [1, 2]);

// 2連単の合計が最大の組が 3-1 なら 3-1
const q = TRIFECTA_ORDER.map(() => 0.001);
for (const k of [2, 4, 5, 6]) q[trifectaIndex(3, 1, k)] = 0.05;
assert.deepEqual(topExacta(q), [3, 1]);

// 同点の2組（2-1 と 1-3 が同じ合計）は辞書順で先の 1-3
const r = TRIFECTA_ORDER.map(() => 0);
for (const k of [4, 5, 6]) r[trifectaIndex(2, 1, k)] = 0.1;
for (const k of [4, 5, 6]) r[trifectaIndex(1, 3, k)] = 0.1;
assert.deepEqual(topExacta(r), [1, 3]);

assert.throws(() => topExacta([0.5, 0.5]), RangeError);
console.log("verify-outer-alert-picks-pure: すべて通った");
