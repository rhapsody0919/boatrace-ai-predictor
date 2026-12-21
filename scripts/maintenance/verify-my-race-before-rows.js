/**
 * guards: /my のレースボード「直前情報」の行を作る buildBeforeRows が、展示の前（展示タイムが空）を展示済みにせず、
 * 最速の艇（表示の2桁で同じなら全部・全艇同じなら無し）と ST の印・部品交換を艇番どおりに返すこと
 */
import assert from "node:assert/strict";
import { buildBeforeRows } from "../../src/pure/myRaceBeforeRows.js";

const empty = buildBeforeRows({});
assert.equal(empty.rows.length, 6);
assert.equal(empty.exhibited, false);
assert.deepEqual(empty.fastest, []);

// 展示の前は過去の平均だけが入る（exhibition_time は null）。展示済みと数えない
const before = buildBeforeRows({ exhibitionTime: [{ boat_number: 1, exhibition_time: null, avg_exhibition_time: 6.78 }] });
assert.equal(before.exhibited, false);
assert.equal(before.rows[0].time, null);

const done = buildBeforeRows({
  exhibitionTime: [
    { boat_number: 1, exhibition_time: "6.80" }, { boat_number: 2, exhibition_time: 6.71 },
    { boat_number: 3, exhibition_time: 6.714 }, { boat_number: 4, exhibition_time: 6.9 },
  ],
  stRows: [{ boat_number: 2, exhibition_st: 0.12, exhibition_start_flag: null }, { boat_number: 5, exhibition_st: 0.01, exhibition_start_flag: "F" }],
  maintenance: [{ boat_number: 4, parts_changed: ["リング×２"], propeller_change: true }],
});
assert.equal(done.exhibited, true);
assert.deepEqual(done.fastest, [2, 3]); // 6.71 と 6.714 は表示の2桁で同じ
assert.equal(done.rows[1].st, 0.12);
assert.equal(done.rows[4].stFlag, "F");
assert.deepEqual(done.rows[3].parts, ["リング×２"]);
assert.equal(done.rows[3].propeller, true);
assert.deepEqual(done.rows[0].parts, []);

const same = buildBeforeRows({ exhibitionTime: [1, 2, 3].map((b) => ({ boat_number: b, exhibition_time: 6.75 })) });
assert.deepEqual(same.fastest, []);
console.log("verify-my-race-before-rows: ok");
