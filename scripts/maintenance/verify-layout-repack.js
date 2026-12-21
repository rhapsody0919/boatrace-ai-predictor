#!/usr/bin/env node
/**
 * ＋パネルの板で並べ替えて決定したとき、PC の置き場（pc）を新しい並びで左上から詰め直し、各パネルの幅・高さを保つこと（置き場の無い物は触らない・入力を変えない）。
 *
 *   node scripts/maintenance/verify-layout-repack.js
 */
import assert from "node:assert/strict";
import { repackByOrder } from "../../src/pure/layoutRepack.js";
import { posOf, POS_VERSION } from "../../src/pure/layoutPos.js";

const it = (card, x, y, w, h) => ({ card, pc: { v: POS_VERSION, x, y, w, h } });
const items = [it("a", 6, 0, 6, 8), it("b", 0, 0, 6, 8), it("c", 0, 8, 12, 6), it("d", 0, 14, 4, 5)];
const frozen = JSON.stringify(items);
const out = repackByOrder(items);
assert.equal(JSON.stringify(items), frozen, "入力を変えない");
// 新しい順（a, b, c, d）で左上から: a(0,0,6x8) b(6,0,6x8) c は入らないので次の段(0,8) d は c の次の段(0,14)
assert.deepEqual(out.map((o) => posOf(o)), [
  { x: 0, y: 0, w: 6, h: 8 }, { x: 6, y: 0, w: 6, h: 8 }, { x: 0, y: 8, w: 12, h: 6 }, { x: 0, y: 14, w: 4, h: 5 },
]);
// 幅・高さは保つ
out.forEach((o, i) => { assert.equal(posOf(o).w, items[i].pc.w); assert.equal(posOf(o).h, items[i].pc.h); });
// 段の高さは一番高い物。次の段はその下
const two = repackByOrder([it("a", 0, 0, 4, 5), it("b", 4, 0, 4, 9), it("c", 8, 0, 4, 5), it("d", 0, 9, 8, 5)]);
assert.equal(posOf(two[3]).y, 9);
// 置き場の無い物は触らない（同じ参照）
const loose = { card: "x" };
const mix = repackByOrder([loose, it("a", 3, 3, 6, 8)]);
assert.equal(mix[0], loose);
assert.deepEqual(posOf(mix[1]), { x: 0, y: 0, w: 6, h: 8 });
console.log("OK: 並べ替えの詰め直し（幅高さを保ち左上から段で詰める・置き場の無い物は触らない）");
