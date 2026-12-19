#!/usr/bin/env node
/**
 * /my の出走表の行の選び（setEntryRow・resetEntryRows）が保存の hook（writeLayout）で書かれ、読み直して描く行に効くことを照らす。
 *
 * 1. 行を外すと保存に書かれ（changed）、読み直した item の indicators に残る。他の部品は変わらない
 * 2. 最後の1行は外せず（last）、書かない
 * 3. 全部の行に戻すと indicators が消える（reset）
 * 4. 出走表の部品が並びに無ければ書かない（missing）
 *
 *   node scripts/maintenance/verify-my-entry-rows-save.js
 */
import assert from "node:assert/strict";

const store = new Map();
const writes = [];
globalThis.window = {
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      writes.push(k);
      store.set(k, String(v));
    },
  },
  addEventListener: () => {},
  removeEventListener: () => {},
};

const { readLayout, writeLayout } = await import("../../src/hooks/useIndicatorLayout.js");
const { MY_RACE_CATALOG: CAT, MY_RACE_SCENE: SCENE } = await import("../../src/pure/myRaceParts.js");
const { layoutKey } = await import("../../src/pure/indicatorLayout.js");
const { ENTRY_ROW_KEYS, ENTRY_TABLE_CARD, resetEntryRows, selectedRowKeys, setEntryRow } = await import("../../src/pure/myEntryRows.js");

const seed = (items) => store.set(layoutKey(SCENE), JSON.stringify({ version: 1, scene: SCENE, items }));
const entryItem = () => readLayout(SCENE, CAT).items.find((it) => it.card === ENTRY_TABLE_CARD);
const toggle = (key, on) => writeLayout(SCENE, CAT, (raw, today) => setEntryRow(raw, key, on, CAT, today));
const reset = () => writeLayout(SCENE, CAT, (raw, today) => resetEntryRows(raw, CAT, today));

// 1. 外すと書かれ、読み直した選びに効く。他の部品は変わらない
seed([{ card: "myRace.before" }, { card: ENTRY_TABLE_CARD }]);
assert.equal(toggle("motor", false), "changed");
assert.equal(writes.length, 1, "changed は保存に書く");
assert.equal(selectedRowKeys(entryItem()).has("motor"), false);
assert.equal(selectedRowKeys(entryItem()).size, ENTRY_ROW_KEYS.length - 1);
assert.deepEqual(readLayout(SCENE, CAT).items.map((it) => it.card), ["myRace.before", ENTRY_TABLE_CARD]);
assert.equal(toggle("motor", true), "changed");
assert.equal(selectedRowKeys(entryItem()).has("motor"), true);

// 2. 最後の1行は外せない（書かない）
seed([{ card: ENTRY_TABLE_CARD, indicators: ["winRate"] }]);
writes.length = 0;
assert.equal(toggle("winRate", false), "last");
assert.equal(writes.length, 0, "last は書かない");
assert.deepEqual([...selectedRowKeys(entryItem())], ["winRate"]);

// 3. 全部の行に戻すと indicators が消える
assert.equal(reset(), "reset");
assert.equal(writes.length, 1, "reset は保存に書く");
assert.equal(selectedRowKeys(entryItem()), null);
assert.equal("indicators" in entryItem(), false);

// 4. 出走表の部品が無ければ書かない
seed([{ card: "myRace.before" }]);
writes.length = 0;
assert.equal(toggle("motor", false), "missing");
assert.equal(reset(), "missing");
assert.equal(writes.length, 0, "missing は書かない");

console.log("OK: verify-my-entry-rows-save");
