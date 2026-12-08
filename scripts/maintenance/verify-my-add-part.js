#!/usr/bin/env node
/**
 * 選手・会場のページの「＋マイボードに足す」（toggleSubjectItems・hasSubjectItem）が、無ければ足し・あれば外し、保存の無い人は既定の上に足し、12個では足さないことを照らす。
 *
 * 保存の無い人が足して既定が消える・同じ選手を2つ足す・外すつもりで別の選手を消すと、/my の並びが壊れる
 * （docs/design/my-dashboard/spec.md §4、tasks.md T5b）。
 *
 *   node scripts/maintenance/verify-my-add-part.js
 */
import assert from "node:assert/strict";
import { MY_DEFAULT_ITEMS, hasSubjectItem, toggleSubjectItems } from "../../src/pure/myParts.js";

const today = "2026-12-08";
const racer = (racerId) => ({ card: "racer.courseStats", params: { racerId } });
const venue = (venueCode) => ({ card: "venue.courseFirstRate", params: { venueCode } });
const cards = (items) => items.map((it) => `${it.card}:${it.params?.racerId ?? it.params?.venueCode ?? ""}`);

// 保存が無い人は既定の6つ＋1つ
const first = toggleSubjectItems(null, racer(4444), today);
assert.equal(first.result, "added");
assert.deepEqual(first.items.slice(0, MY_DEFAULT_ITEMS.length), [...MY_DEFAULT_ITEMS], "既定を残す");
assert.deepEqual(cards(first.items).at(-1), "racer.courseStats:4444");
assert.equal(hasSubjectItem(first.items, racer(4444)), true);
assert.equal(hasSubjectItem(first.items, racer(4445)), false, "ほかの選手は入っていない");
assert.equal(hasSubjectItem(null, racer(4444)), false);

// 別の選手・会場は並べて足せる。同じ選手をもう一度押すとその選手だけ外す
const two = toggleSubjectItems(first.items, racer(4445), today);
const three = toggleSubjectItems(two.items, venue(12), today);
assert.equal(three.result, "added");
const removed = toggleSubjectItems(three.items, racer(4444), today);
assert.equal(removed.result, "removed");
assert.equal(hasSubjectItem(removed.items, racer(4444)), false);
assert.equal(hasSubjectItem(removed.items, racer(4445)), true, "ほかの選手は消さない");
assert.equal(hasSubjectItem(removed.items, venue(12)), true);
assert.equal(removed.items.length, three.items.length - 1);

// 12個では足さない（外すのはできる）
let full = [...MY_DEFAULT_ITEMS];
for (let id = 1; full.length < 12; id += 1) full = toggleSubjectItems(full, racer(id), today).items;
const over = toggleSubjectItems(full, venue(3), today);
assert.equal(over.result, "limit");
assert.equal(over.items.length, 12);
assert.equal(toggleSubjectItems(full, racer(1), today).result, "removed");

// 主語が正しくない物は足さない
assert.equal(toggleSubjectItems(null, venue(25), today).result, "invalid");
assert.equal(toggleSubjectItems(null, racer("4444"), today).result, "invalid");

console.log("OK: verify-my-add-part");
