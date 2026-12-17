#!/usr/bin/env node
/**
 * 部品を動かす・大きさを変える計算（moveTo・resizeTo）が、重なりを作らず、ぶつかる部品を下へ押して上へ詰め、入力を変えないこと（ADR-0108 の追記 2026-12-17）。
 *
 * 1. moveTo: 動かした部品はその列に置き、ぶつかる部品は下へ押す。空いた所は上へ詰まる。格子の外は内へ寄せる
 * 2. resizeTo: 左上は動かさず、最小・最大・格子の右端で止める。伸ばした分だけ下の部品を押す
 * 3. どの操作の後も、重なりが無く 12列の内。入力を変えない。不正な指定は元の配列を返す
 *
 *   node scripts/maintenance/verify-layout-move.js
 */
import assert from "node:assert/strict";
import { moveTo, resizeTo } from "../../src/pure/layoutMove.js";
import { COLS, H_MAX } from "../../src/pure/layoutPos.js";

const P = (x, y, w, h) => ({ x, y, w, h });

function assertSound(ps, label) {
  for (const p of ps) assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= COLS, `${label}: 列の内 ${JSON.stringify(p)}`);
  ps.forEach((a, i) => ps.slice(i + 1).forEach((b) => {
    const hit = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    assert.ok(!hit, `${label}: 重なり ${JSON.stringify(a)} ${JSON.stringify(b)}`);
  }));
}

// 既定に近い4つ（1/2 の2段）
const base = [P(0, 0, 6, 8), P(6, 0, 6, 8), P(0, 8, 6, 8), P(6, 8, 6, 8)];
const snapshot = JSON.stringify(base);

// 1. moveTo
const swapped = moveTo(base, 3, { x: 0, y: 0 });
assertSound(swapped, "左上へ動かす");
assert.deepEqual(swapped, [P(0, 8, 6, 8), P(6, 0, 6, 8), P(0, 16, 6, 8), P(0, 0, 6, 8)], "左上の部品は下へ押される");
const right = moveTo(base, 0, { x: 6, y: 0 });
assertSound(right, "右へ動かす");
assert.deepEqual(right, [P(6, 0, 6, 8), P(6, 8, 6, 8), P(0, 0, 6, 8), P(6, 16, 6, 8)], "空いた左の列は上へ詰まる");
assert.deepEqual(moveTo(base, 1, { x: 9, y: 40 }), [P(0, 0, 6, 8), P(6, 8, 6, 8), P(0, 8, 6, 8), P(6, 0, 6, 8)],
  "格子の外は右端へ寄せる。下の端へ動かすと下の部品が上へ詰まり、入れ替わる");
assert.deepEqual(moveTo(base, 0, { x: -3, y: -2 }), base, "左上の外は (0,0)");
assert.equal(JSON.stringify(base), snapshot, "入力を変えない");

// 2. resizeTo
const wide = resizeTo(base, 0, { w: 12, h: 8 });
assertSound(wide, "全幅に");
assert.deepEqual(wide, [P(0, 0, 12, 8), P(6, 8, 6, 8), P(0, 8, 6, 8), P(6, 16, 6, 8)], "伸ばした分だけ右の部品が下へ");
const tall = resizeTo(base, 1, { w: 6, h: 12 });
assert.deepEqual(tall, [P(0, 0, 6, 8), P(6, 0, 6, 12), P(0, 8, 6, 8), P(6, 12, 6, 8)], "下へ伸ばすと下の部品を押す");
const narrow = resizeTo(base, 0, { w: 3, h: 8 }, { minW: 4 });
assert.deepEqual(narrow[0], P(0, 0, 4, 8), "最小の幅で止める");
assert.deepEqual(resizeTo(base, 1, { w: 12, h: 8 })[1], P(6, 0, 6, 8), "格子の右端で止める（左上は動かさない）");
assert.equal(resizeTo(base, 0, { w: 6, h: 99 })[0].h, H_MAX, "段の上限");
assert.equal(resizeTo(base, 0, { w: 6, h: 12 }, { maxH: 10 })[0].h, 10, "部品ごとの最大の段");
assert.equal(resizeTo(base, 0, { w: 12, h: 8 }, { maxW: 8 })[0].w, 8, "部品ごとの最大の幅");
assert.equal(JSON.stringify(base), snapshot, "入力を変えない");

// 3. 不正な指定
assert.equal(moveTo(base, 9, { x: 0, y: 0 }), base, "無い部品");
assert.equal(moveTo(base, 0, { x: 1.5, y: 0 }), base);
assert.equal(resizeTo(base, 0, { w: "6", h: 8 }), base);

// 何度動かしても重ならない（決まった並びで全部の位置へ）
for (let i = 0; i < base.length; i += 1)
  for (let x = 0; x <= COLS; x += 3)
    for (let y = 0; y <= 24; y += 4) assertSound(moveTo(base, i, { x, y }), `moveTo(${i}, ${x}, ${y})`);

console.log("verify-layout-move: OK");
