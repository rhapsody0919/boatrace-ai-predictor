#!/usr/bin/env node
/**
 * 部品の切り替えの選び（setItemView・viewOf）が保存の hook（writeLayout・useIndicatorLayout の view）で書かれ、読み直して描く選びに効くことを照らす。
 *
 * 1. 選ぶと保存に書かれ（viewed）、読み直した item の view に残る。ほかの欄と部品は変わらない
 * 2. null で既定に戻すと view の欄が消える
 * 3. 文字列でない・空・長すぎる値は書かない（invalid）。並びに無い鍵も書かない（missing）
 * 4. 描くときは部品が知っている view だけを使い、知らない値・壊れた値は既定にする
 *
 *   node scripts/maintenance/verify-layout-view.js
 */
import assert from "node:assert/strict";

// 手元の保存の代わり（書いた回数を数える）
class MemoryStorage {
  data = new Map();
  writes = 0;
  getItem(k) {
    return this.data.get(k) ?? null;
  }
  setItem(k, v) {
    this.writes += 1;
    this.data.set(k, String(v));
  }
}
const storage = new MemoryStorage();
globalThis.window = { localStorage: storage, addEventListener() {}, removeEventListener() {} };

const { readLayout, writeLayout } = await import("../../src/hooks/useIndicatorLayout.js");
const { MY_RACE_CATALOG: CAT, MY_RACE_SCENE: SCENE } = await import("../../src/pure/myRaceParts.js");
const { itemKey, layoutKey } = await import("../../src/pure/indicatorLayout.js");
const { setItemView, viewOf } = await import("../../src/pure/layoutView.js");

const CARD = "myRace.course.firstRate";
const seed = (items) => storage.data.set(layoutKey(SCENE), JSON.stringify({ version: 1, scene: SCENE, items }));
const item = () => readLayout(SCENE, CAT).items.find((it) => it.card === CARD);
const keyOf = () => itemKey(item(), CAT);
const choose = (key, view) => writeLayout(SCENE, CAT, (raw, today) => setItemView(raw, key, view, CAT, today));

// 1. 選ぶと書かれ、ほかの欄と部品は変わらない
seed([{ card: "myRace.before" }, { card: CARD, span: 2 }]);
assert.equal(choose(keyOf(), "top2Rate"), "viewed");
assert.equal(storage.writes, 1, "viewed は保存に書く");
assert.equal(item().view, "top2Rate");
assert.equal(item().span, 2, "ほかの欄は残す");
assert.deepEqual(readLayout(SCENE, CAT).items.map((it) => it.card), ["myRace.before", CARD]);

// 2. null で既定に戻すと欄が消える
assert.equal(choose(keyOf(), null), "viewed");
assert.equal("view" in item(), false);

// 3. 壊れた値・並びに無い鍵は書かない
storage.writes = 0;
for (const bad of [3, "", "x".repeat(33), undefined, {}]) assert.equal(choose(keyOf(), bad), "invalid");
assert.equal(choose("no-such-key", "top2Rate"), "missing");
assert.equal(storage.writes, 0, "invalid・missing は書かない");

// 4. 描くときは知っている view だけ
const allowed = ["firstRate", "top2Rate"];
assert.equal(viewOf({ view: "top2Rate" }, allowed, "firstRate"), "top2Rate");
assert.equal(viewOf({ view: "avgSt" }, allowed, "firstRate"), "firstRate");
assert.equal(viewOf({ view: 7 }, allowed, "firstRate"), "firstRate");
assert.equal(viewOf({}, allowed, "firstRate"), "firstRate");
assert.equal(viewOf(undefined, allowed, "firstRate"), "firstRate");

console.log("OK: verify-layout-view");
