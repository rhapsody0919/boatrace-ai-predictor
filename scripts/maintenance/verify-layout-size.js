#!/usr/bin/env node
/**
 * 部品の大きさ（span 1〜4（1/3・1/2・2/3・全幅）・rows 1〜4）の読み書きが、保存を壊さず、読んでも書き戻さないこと（ADR-0108 決定2・案1.5）。
 *
 * 1. sizeOf: 範囲の中の整数だけを大きさとして返し、無い・範囲の外・小数・文字は null（既定扱い）
 * 2. setItemSize: 渡した欄だけ変え、card・ほかの item・並びはそのまま。null で欄を消す（既定に戻す）
 * 3. 範囲の外・空の指定は invalid で、items は元のまま。鍵が無ければ missing
 * 4. 読むだけでは保存の items を書き換えない（sizeOf は入力を変えない）
 * 5. 大きさを持つ item を addItem・removeItem・moveItem しても大きさが残る
 *
 *   node scripts/maintenance/verify-layout-size.js
 */
import assert from "node:assert/strict";
import { sizeOf, setItemSize, SPAN_TRACKS, DEFAULT_TRACKS } from "../../src/pure/layoutSize.js";
import { addItem, moveItem, removeItem, itemKey } from "../../src/pure/indicatorLayout.js";
import { MY_RACE_CATALOG } from "../../src/pure/myRaceParts.js";

const C = MY_RACE_CATALOG;
const T = "2026-12-16";
const KEY = (card) => itemKey({ card }, C);

// 1
assert.deepEqual(sizeOf({ card: "x" }), { span: null, rows: null });
assert.deepEqual(sizeOf({ span: 2, rows: 4 }), { span: 2, rows: 4 });
for (const bad of [0, 5, 1.5, "2", null, -1, NaN])
  assert.equal(sizeOf({ span: bad }).span, null, `span=${String(bad)} は既定扱い`);
assert.equal(sizeOf({ rows: 5 }).rows, null);
assert.equal(sizeOf({ span: 4 }).span, 4, "全幅");
assert.equal(sizeOf({ span: 5 }).span, null);
assert.deepEqual(sizeOf(undefined), { span: null, rows: null });

assert.deepEqual(Object.values(SPAN_TRACKS), [2, 3, 4, 6], "1/3・1/2・2/3・全幅の列数（内部6列）");
assert.equal(DEFAULT_TRACKS, 3, "既定は1/2（今の2列）");

// 2
const base = [{ card: "myRace.before" }, { card: "myRace.period.winRate", span: 2 }, { card: "myRace.meet.score" }];
const snapshot = JSON.stringify(base);
const a = setItemSize(base, KEY("myRace.before"), { rows: 3 }, C, T);
assert.equal(a.result, "sized");
assert.deepEqual(a.items, [{ card: "myRace.before", rows: 3 }, base[1], base[2]]);
const b = setItemSize(a.items, KEY("myRace.before"), { span: 3 }, C, T);
assert.deepEqual(b.items[0], { card: "myRace.before", rows: 3, span: 3 }, "渡さなかった rows は残る");
const c = setItemSize(b.items, KEY("myRace.before"), { span: null, rows: null }, C, T);
assert.deepEqual(c.items[0], { card: "myRace.before" }, "null で欄が消える");
assert.equal(JSON.stringify(base), snapshot, "入力の items は書き換えない");

// 3
for (const size of [{ span: 5 }, { rows: 0 }, { span: 1.5 }, { span: "2" }, {}, null, { foo: 1 }]) {
  const r = setItemSize(base, KEY("myRace.before"), size, C, T);
  assert.equal(r.result, "invalid", JSON.stringify(size));
  assert.deepEqual(r.items, base);
}
assert.equal(setItemSize(base, KEY("myRace.recent10"), { span: 2 }, C, T).result, "missing");

// 4・5
const sized = [{ card: "myRace.before", span: 2, rows: 2 }, { card: "myRace.period.winRate", span: 3 }];
const moved = moveItem(sized, KEY("myRace.before"), KEY("myRace.period.winRate"), C, T);
assert.deepEqual(moved.items, [sized[1], sized[0]], "並べ替えで大きさが残る");
const added = addItem(sized, { card: "myRace.meet.score" }, C, T);
assert.deepEqual(added.items.slice(0, 2), sized, "足しても既存の大きさが残る");
const removed = removeItem(sized, KEY("myRace.before"), C, T);
assert.deepEqual(removed.items, [sized[1]], "外しても残りの大きさが残る");
const unknown = [{ card: "future.part", span: 9 }, ...sized];
assert.deepEqual(setItemSize(unknown, KEY("myRace.before"), { rows: 1 }, C, T).items[0], unknown[0], "知らない card は触らない");

console.log("OK: 部品の大きさ（読み・書き・範囲・ほかの欄と並びを壊さない）");
