#!/usr/bin/env node
/**
 * ドラッグの手の動き（px）を格子のマス（12列×40px）に直す計算が、マスの境で行き来せず（遊び 3/4 マス）、6px まではドラッグを始めないこと（ADR-0108 の追記 2026-12-17）。
 *
 * 1. gridMetrics: 幅から 1列の幅と 1マスの px（列は隙間込み、段は 40px＋隙間）
 * 2. pastDragStart: 6px 以下は始めない
 * 3. snapMove・snapResize: 半マスを超えたら次のマス。前のマスがあれば 3/4 マス動くまで変えない。上の端（y<0）・幅と高さ 0 にしない
 * 4. pxBox: 置き場 → 塗った面の px（隙間の分を引く）
 *
 *   node scripts/maintenance/verify-layout-grid.js
 */
import assert from "node:assert/strict";
import { gridMetrics, pastDragStart, snapMove, snapResize, pxBox, GAP_PX, DRAG_START_PX } from "../../src/pure/layoutGrid.js";

// 1. 1440px の本文（左右の余白の後 1392px）: 1列 105px、1マス 117px、1段 52px
assert.equal(GAP_PX, 12);
const m = gridMetrics(1392);
assert.deepEqual(m, { colW: 105, stepX: 117, stepY: 52, gapPx: 12 });
assert.deepEqual(gridMetrics(1392, 20), { colW: (1392 - 220) / 12, stepX: (1392 - 220) / 12 + 20, stepY: 60, gapPx: 20 });
assert.equal(gridMetrics(50).colW, 0, "隙間より狭い幅は 0");

// 2. 6px
assert.equal(DRAG_START_PX, 6);
assert.equal(pastDragStart(3, 4), false, "5px は始めない");
assert.equal(pastDragStart(6, 0), false, "6px ちょうどは始めない");
assert.equal(pastDragStart(5, 4), true, "6.4px で始める");
assert.equal(pastDragStart(-7, 0), true, "左へも");

// 3. 動かす
const start = { x: 2, y: 4, w: 6, h: 8 };
assert.deepEqual(snapMove(start, 0, 0, m), { x: 2, y: 4 });
assert.deepEqual(snapMove(start, 0.4 * 117, 0.4 * 52, m), { x: 2, y: 4 }, "半マス未満は動かない");
assert.deepEqual(snapMove(start, 0.6 * 117, 0.6 * 52, m), { x: 3, y: 5 }, "半マスを超えたら次");
assert.deepEqual(snapMove(start, -3 * 117, -10 * 52, m), { x: -1, y: 0 }, "上の端より上へは行かない（左右の外は moveTo が寄せる）");
const prev = { x: 3, y: 5 };
assert.deepEqual(snapMove(start, 0.4 * 117, 0.4 * 52, m, prev), { x: 3, y: 5 }, "前のマスから 3/4 未満の戻りは変えない（震えを防ぐ）");
assert.deepEqual(snapMove(start, 0.2 * 117, 0.2 * 52, m, prev), { x: 2, y: 4 }, "3/4 戻ったら元のマス");
assert.deepEqual(snapMove(start, 1.8 * 117, 0.6 * 52, m, prev), { x: 4, y: 5 }, "3/4 進んだら次のマス（y は 3/4 未満なのでそのまま）");
assert.deepEqual(snapMove(start, 1.6 * 117, 0.6 * 52, m, prev), { x: 3, y: 5 }, "3/4 未満の進みは変えない");

// 大きさ
const size = { w: 6, h: 8 };
assert.deepEqual(snapResize(size, 0.6 * 117, -0.6 * 52, m), { w: 7, h: 7 });
assert.deepEqual(snapResize(size, 0.4 * 117, 0, m, { w: 7, h: 8 }), { w: 7, h: 8 }, "遊び");
assert.deepEqual(snapResize(size, -20 * 117, -20 * 52, m), { w: 1, h: 1 }, "0 にしない（最小は resizeTo が決める）");

// 4. 塗った面
assert.deepEqual(pxBox({ x: 6, y: 8, w: 6, h: 4 }, m), { left: 702, top: 416, width: 690, height: 196 });
assert.deepEqual(pxBox({ x: 0, y: 0, w: 12, h: 1 }, m), { left: 0, top: 0, width: 1392, height: 40 }, "全幅は本文の幅、1段は 40px");

console.log("verify-layout-grid: OK");
