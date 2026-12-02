#!/usr/bin/env node
/**
 * 「＋気になる」（race.pins に今日のレースを足す・外す、spec §4・screens §4）の決まりを照らす。
 *
 * 1. 保存が無い人が加えると、既定の6つ＋気になるレースの部品（最初の1回で既定を消さない）
 * 2. 部品があれば raceIds に足すだけ（部品を2つ作らない）。もう一度押すと外す。最後の1つを外すと部品ごと外す
 * 3. 10件で足さない（limit）。部品が12個で気になるレースが無ければ足さない（limit）
 * 4. 今日でないレース・形の悪い raceId は invalid（書かない）。過ぎたレースは落としてから数える
 * 5. 知らない card は位置を保って残す。引数を変えない
 *
 *   node scripts/maintenance/verify-my-race-pins.js
 */
import assert from "node:assert/strict";

const { togglePinItems, isPinned, MY_DEFAULT_ITEMS, PIN_LIMIT } = await import("../../src/pure/myParts.js");

const TODAY = "2026-12-03";
const id = (r, v = 12, d = TODAY) => `${d}-${String(v).padStart(2, "0")}-${String(r).padStart(2, "0")}`;
const cards = (items) => items.map((it) => it.card);

// 1
let r = togglePinItems(null, id(3), TODAY);
assert.equal(r.result, "added");
assert.deepEqual(cards(r.items), [...cards(MY_DEFAULT_ITEMS), "race.pins"], "保存が無い人が加えて既定が消えている");
assert.ok(isPinned(r.items, id(3)));

// 2
r = togglePinItems(r.items, id(5), TODAY);
assert.equal(r.result, "added");
assert.equal(r.items.filter((it) => it.card === "race.pins").length, 1, "気になるレースの部品を2つ作っている");
assert.deepEqual(r.items.at(-1).params.raceIds, [id(3), id(5)]);
r = togglePinItems(r.items, id(3), TODAY);
assert.equal(r.result, "removed");
assert.deepEqual(r.items.at(-1).params.raceIds, [id(5)]);
assert.ok(!isPinned(r.items, id(3)));
r = togglePinItems(r.items, id(5), TODAY);
assert.equal(r.result, "removed");
assert.ok(!r.items.some((it) => it.card === "race.pins"), "最後の1つを外しても部品が残っている");

// 3
const full = [{ card: "race.pins", params: { raceIds: Array.from({ length: PIN_LIMIT }, (_, i) => id(i + 1)) } }];
assert.equal(togglePinItems(full, id(11), TODAY).result, "limit", "10件を超えて足している");
const twelve = Array.from({ length: 12 }, (_, i) => ({ card: "racer.courseStats", params: { racerId: 4000 + i } }));
assert.equal(togglePinItems(twelve, id(1), TODAY).result, "limit", "部品が12個なのに気になるレースを足している");

// 4
assert.equal(togglePinItems([], id(1, 12, "2026-12-02"), TODAY).result, "invalid", "昨日のレースを足している");
assert.equal(togglePinItems([], "x", TODAY).result, "invalid");
const withPast = [{ card: "race.pins", params: { raceIds: [id(1, 12, "2026-12-02"), id(2)] } }];
r = togglePinItems(withPast, id(4), TODAY);
assert.deepEqual(r.items[0].params.raceIds, [id(2), id(4)], "過ぎたレースを落としていない");

// 5
const withUnknown = [{ card: "future.x" }, { card: "race.pins", params: { raceIds: [id(1)] } }];
const frozen = Object.freeze(withUnknown.map((it) => Object.freeze(it)));
r = togglePinItems(frozen, id(2), TODAY);
assert.deepEqual(cards(r.items), ["future.x", "race.pins"], "知らない card の位置を変えている");

console.log("OK: verify-my-race-pins");
