#!/usr/bin/env node
/**
 * ＋パネルの決定（applyBatch・commitBatch）が、外す・足すを1回で保存に書き、元に戻すが決定の前の保存だけを戻すことを照らす。
 *
 * 1. 外す → 足すの順に当て、足す物は末に入る。書くのは1回（batched）
 * 2. 何も変わらない下書きは書かない（unchanged）。知らない部品を足す下書きは何も書かない（invalid）
 * 3. 元に戻すは決定の前の保存へ戻す（undone）。保存が無かった人は保存を消して既定に戻る
 * 4. 決定の後にほかで保存が変わったら戻さない（conflict）
 * 5. 知らない card（新しい版の部品）は外す・足すの後も残る
 *
 *   node scripts/maintenance/verify-layout-batch.js
 */
import assert from "node:assert/strict";

// 手元の保存の代わり。書いた・消した回数を数える
const saved = new Map();
let touched = 0;
const fakeStorage = {
  getItem: (k) => saved.get(k) ?? null,
  setItem(k, v) {
    touched += 1;
    saved.set(k, String(v));
  },
  removeItem(k) {
    touched += 1;
    saved.delete(k);
  },
};
globalThis.window = { localStorage: fakeStorage, addEventListener() {}, removeEventListener() {} };

const { commitBatch, readLayout } = await import("../../src/hooks/useIndicatorLayout.js");
const { MY_RACE_CATALOG: CAT, MY_RACE_SCENE: SCENE } = await import("../../src/pure/myRaceParts.js");
const { itemKey, layoutKey } = await import("../../src/pure/indicatorLayout.js");

const KEY = layoutKey(SCENE);
const put = (items) => saved.set(KEY, JSON.stringify({ version: 1, scene: SCENE, items }));
const cards = () => readLayout(SCENE, CAT).items.map((it) => it.card);
const keyOfCard = (card) => itemKey({ card }, CAT);

// 1. 外す → 足す。1回だけ書く
put([{ card: "myRace.before" }, { card: "myRace.recent10" }]);
touched = 0;
const done = commitBatch(SCENE, CAT, { remove: [keyOfCard("myRace.before")], add: [{ card: "myRace.motor.top2Rate" }, { card: "myRace.meet.score" }] });
assert.equal(done.result, "batched");
assert.equal(touched, 1, "決定は1回で書く");
assert.deepEqual(cards(), ["myRace.recent10", "myRace.motor.top2Rate", "myRace.meet.score"]);

// 3. 元に戻すと決定の前へ
assert.equal(done.undo(), "undone");
assert.deepEqual(cards(), ["myRace.before", "myRace.recent10"]);

// 2. 変わらない下書き・知らない部品は書かない
touched = 0;
assert.equal(commitBatch(SCENE, CAT, { remove: [], add: [{ card: "myRace.recent10" }] }).result, "unchanged");
assert.equal(commitBatch(SCENE, CAT, { remove: [keyOfCard("myRace.before")], add: [{ card: "race.pins" }] }).result, "invalid");
assert.equal(touched, 0, "unchanged・invalid は書かない");
assert.deepEqual(cards(), ["myRace.before", "myRace.recent10"]);

// 3. 保存が無かった人は、戻すと保存を消して既定へ
saved.clear();
const first = commitBatch(SCENE, CAT, { remove: [], add: [{ card: "myRace.recent10" }] });
assert.equal(first.result, "batched");
assert.equal(first.undo(), "undone");
assert.equal(saved.has(KEY), false);
assert.deepEqual(cards(), CAT.defaults.map((it) => it.card));

// 4. 決定の後にほかで変わったら戻さない
put([{ card: "myRace.before" }]);
const later = commitBatch(SCENE, CAT, { remove: [], add: [{ card: "myRace.recent10" }] });
put([{ card: "myRace.meet.score" }]); // 別のタブの書き込み
assert.equal(later.undo(), "conflict");
assert.deepEqual(cards(), ["myRace.meet.score"]);

// 5. 知らない card は残る
put([{ card: "myRace.future.part" }, { card: "myRace.before" }]);
assert.equal(commitBatch(SCENE, CAT, { remove: [keyOfCard("myRace.before")], add: [{ card: "myRace.recent10" }] }).result, "batched");
assert.deepEqual(JSON.parse(saved.get(KEY)).items.map((it) => it.card), ["myRace.future.part", "myRace.recent10"]);

console.log("OK: verify-layout-batch");
