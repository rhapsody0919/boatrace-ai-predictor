#!/usr/bin/env node
/**
 * /my の並べ方の保存の hook（useIndicatorLayout）の状態の移り・書き戻さない・書けない時の返り値を照らす（plan.md §2）。
 *
 * 1. 状態: 保存が無い→default・保存あり→saved・全部外した→empty・新しい版→newer・壊れた／読めない→broken（どれも既定を描く）
 * 2. 保存の文字列が同じ間は同じ物を返す（React の useSyncExternalStore が要る）
 * 3. 読むだけでは書かない。newer・broken には書かない（locked）。書くのは added・removed・moved の時だけ
 * 4. 保存が無い人が足すと既定の4つ＋1つ。押した時に保存を読み直す（別のタブの変更を消さない）
 * 5. 書けない時は save_failed、容量の超過は storage_full
 *
 *   node scripts/maintenance/verify-my-layout-store.js
 */
import assert from "node:assert/strict";

const store = new Map();
let failRead = false;
let failWrite = null;
const writes = [];
globalThis.window = {
  localStorage: {
    getItem: (k) => {
      if (failRead) throw new Error("SecurityError");
      return store.has(k) ? store.get(k) : null;
    },
    setItem: (k, v) => {
      if (failWrite) throw failWrite;
      writes.push(k);
      store.set(k, String(v));
    },
  },
  addEventListener: () => {},
  removeEventListener: () => {},
};
const errors = [];
console.error = (...a) => errors.push(a.join(" "));

const { readLayout, writeLayout } = await import("../../src/hooks/useIndicatorLayout.js");
const { MY_CATALOG, MY_SCENE } = await import("../../src/pure/myParts.js");
const { layoutKey, addItem, removeItem, moveItem, itemKey } = await import("../../src/pure/indicatorLayout.js");

const KEY = layoutKey(MY_SCENE);
const read = () => readLayout(MY_SCENE, MY_CATALOG);
const save = (items, version = 1) => store.set(KEY, JSON.stringify({ version, scene: MY_SCENE, items }));
const add = (item) => writeLayout(MY_SCENE, MY_CATALOG, (raw, today) => addItem(raw, item, MY_CATALOG, today));
const remove = (key) => writeLayout(MY_SCENE, MY_CATALOG, (raw, today) => removeItem(raw, key, MY_CATALOG, today));
const move = (a, b) => writeLayout(MY_SCENE, MY_CATALOG, (raw, today) => moveItem(raw, a, b, MY_CATALOG, today));
const cards = () => JSON.parse(store.get(KEY)).items.map((it) => it.card);
const defaults = MY_CATALOG.defaults.map((it) => it.card);

// 1・2. 状態と同じ物
assert.equal(read().status, "default");
assert.deepEqual(read().items.map((it) => it.card), defaults);
assert.equal(read(), read(), "保存が同じなのに毎回別の物を返している（描き直しが止まらない）");
assert.equal(writes.length, 0, "読んだだけで書いている");
save([{ card: "my.favoriteRuns" }]);
assert.equal(read().status, "saved");
save([]);
assert.equal(read().status, "empty", "全部外した保存を既定に戻している");
save([{ card: "my.favoriteRuns" }], 2);
assert.equal(read().status, "newer");
store.set(KEY, "{");
assert.equal(read().status, "broken");
assert.deepEqual(read().items.map((it) => it.card), defaults, "壊れた保存で既定を描いていない");
failRead = true;
const failed = read();
assert.equal(failed.status, "broken", "読めない端末で broken にしていない");
assert.equal(read(), failed, "読めない間に毎回別の物を返している");
assert.equal(errors.filter((e) => e.includes("Layout read failed")).length, 1, "読めない記録を何度も出している");
assert.equal(add({ card: "my.favoriteVenuesToday" }), "save_failed", "読めない時に書いている");
failRead = false;

// 3. newer・broken には書かない
assert.equal(add({ card: "my.favoriteVenuesToday" }), "locked", "壊れた保存に書いている");
save([{ card: "my.favoriteRuns" }], 2);
assert.equal(remove("my.favoriteRuns"), "locked", "新しい版の保存に書いている");
assert.equal(writes.length, 0);

// 4. 保存が無い人が足す・押した時に読み直す
store.delete(KEY);
assert.equal(add({ card: "my.favoriteVenuesToday" }), "added");
assert.deepEqual(cards(), [...defaults, "my.favoriteVenuesToday"], "保存が無い人が足して既定が消えている");
assert.equal(read().status, "saved");
assert.equal(add({ card: "my.favoriteVenuesToday" }), "exists");
assert.equal(writes.length, 1, "exists で書いている");
const other = [...JSON.parse(store.get(KEY)).items, { card: "racer.courseStats", params: { racerId: 4320 } }];
save(other); // 別のタブが足した
assert.equal(remove(itemKey({ card: "my.formRanking" }, MY_CATALOG)), "removed");
assert.ok(cards().includes("racer.courseStats"), "押した時に保存を読み直していない（別のタブの変更を消した）");
assert.equal(move("my.favoriteVenuesToday", "my.upcomingDeadline"), "moved");
assert.equal(cards()[0], "my.favoriteVenuesToday");
assert.equal(remove("nope"), "missing");

// 5. 書けない時
failWrite = Object.assign(new Error("full"), { name: "QuotaExceededError" });
assert.equal(add({ card: "my.formRanking" }), "storage_full", "容量の超過を分けていない");
failWrite = new Error("denied");
assert.equal(add({ card: "my.formRanking" }), "save_failed");
failWrite = null;

console.log("OK: verify-my-layout-store");
