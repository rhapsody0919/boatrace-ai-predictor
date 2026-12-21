#!/usr/bin/env node
/**
 * /my の部品の数に上限が無いこと（オーナー 2026-12-17「上限24というのは不要」）と、古い版が書いた後も部品が消えないことを守る。
 * DB 接続は不要。保存の純関数（src/pure/indicatorLayout.js・myParts.js）を呼ぶ。
 *
 *   1. 30個の保存は30個とも描く。30個の上に足しても足せる（limit を返さない）
 *   2. 書く操作（外す・並べ替え・選手の部品の足し外し・気になるレース）は、上限を超えた生の items から外した分しか減らさない
 *      （古い版（上限12）が新しい保存を書き換える場面と同じ構図。12個目より後の部品と知らない card も残る）
 *   3. 気になるレースの10件の上限（PIN_LIMIT）は部品の数の上限と別で、残る
 *
 *   node scripts/maintenance/verify-my-no-part-limit.js
 */
import assert from "node:assert/strict";
import {
  addItem, itemKey, moveItem, normalizeLayout, parseLayout, removeItem,
} from "../../src/pure/indicatorLayout.js";
import { MY_CATALOG, MY_SCENE, PIN_LIMIT, toggleSubjectItems, togglePinItems } from "../../src/pure/myParts.js";

const TODAY = "2026-12-01";
const racer = (racerId) => ({ card: "racer.courseStats", params: { racerId } });
const save = (items) => JSON.stringify({ version: 1, scene: MY_SCENE, items });
const thirty = Array.from({ length: 30 }, (_, i) => racer(4000 + i));
const raw = [{ card: "future.unknownPart" }, ...thirty];

// 1
assert.equal(normalizeLayout(parseLayout(save(thirty), MY_SCENE), MY_CATALOG, TODAY).items.length, 30, "30個の保存を全部描かない");
const added = addItem(thirty, { card: "my.formRanking" }, MY_CATALOG, TODAY);
assert.equal(added.result, "added", "30個の上に足せない");
assert.equal(added.items.length, 31);
assert.equal(toggleSubjectItems(raw, racer(5000), TODAY).result, "added", "選手ページの「＋マイボードに足す」が31個目で足せない");

// 2
const key = (it) => itemKey(it, MY_CATALOG);
const removed = removeItem(raw, key(thirty[20]), MY_CATALOG, TODAY);
assert.equal(removed.items.length, raw.length - 1, "外すと1つより多く減る");
assert.ok(removed.items.some((it) => it.card === "future.unknownPart"), "外すと知らない card が消える");
assert.ok(removed.items.some((it) => it.params?.racerId === 4029), "外すと12個目より後の部品が消える");
const moved = moveItem(raw, key(thirty[29]), key(thirty[0]), MY_CATALOG, TODAY);
assert.equal(moved.result, "moved");
assert.equal(moved.items.length, raw.length, "並べ替えで件数が変わる");
assert.equal(moved.items[0].card, "future.unknownPart", "並べ替えで知らない card の位置が動く");
assert.equal(moved.items[1].params.racerId, 4029, "30個目を先頭へ動かせない");
assert.equal(toggleSubjectItems(raw, thirty[5], TODAY).items.length, raw.length - 1, "選手の部品を外すと1つより多く減る");
const pinned = togglePinItems(raw, "2026-12-01-01-01", TODAY);
assert.equal(pinned.result, "added", "31個の上に気になるレースを足せない");
assert.equal(pinned.items.length, raw.length + 1);

// 3
const pins = [{ card: "race.pins", params: { raceIds: Array.from({ length: PIN_LIMIT }, (_, i) => `2026-12-01-01-${String(i + 1).padStart(2, "0")}`) } }];
assert.equal(togglePinItems(pins, "2026-12-01-02-01", TODAY).result, "limit", "気になるレースの10件の上限が外れた");

console.log("verify-my-no-part-limit: OK（30個を描き・足せ、書く操作は外した分しか減らさず、気になるレースの10件は残る）");
