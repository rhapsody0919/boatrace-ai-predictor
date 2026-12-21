#!/usr/bin/env node
/**
 * /ai-prediction の「今日の注目」（src/pure/aiPredictionTodayFocus.js）の選び方を守る: 本命の1着の見込みが高い順に上位N件、同じなら締切の早い順、
 * 結果の出たレースにだけ着を付け（着なしは rank=null）、結果の無いレースは finished=false。
 */
import assert from "node:assert/strict";
import { focusPicks } from "../../src/pure/aiPredictionTodayFocus.js";

const item = (id, time, pcts) => {
  const fav = pcts.indexOf(Math.max(...pcts)) + 1;
  return { race_id: id, venue_code: 1, race_number: 1, start_time: time, pcts, shown: pcts.map(String), fav };
};
const items = [
  item("a", "10:00", [40, 20, 10, 10, 10, 10]),
  item("b", "10:30", [62, 10, 10, 6, 6, 6]),
  item("c", "11:00", [40, 25, 15, 10, 5, 5]),
  item("d", "11:30", [55, 15, 10, 10, 5, 5]),
];
const finish = new Map([["b", new Map([[1, 4]])], ["c", new Map([[2, 1]])]]);
const rows = focusPicks(items, finish, 3);
assert.deepEqual(rows.map((r) => r.race_id), ["b", "d", "a"], "見込みの高い順。40% が並ぶ a と c は締切の早い a");
assert.deepEqual([rows[0].finished, rows[0].rank], [true, 4], "結果が出たレースは本命の着");
assert.deepEqual([rows[1].finished, rows[1].rank], [false, null], "結果の無いレースは着を付けない");
const c = focusPicks(items, finish, 4).find((r) => r.race_id === "c");
assert.deepEqual([c.finished, c.rank], [true, null], "結果はあるが本命が完走していなければ着なし");
assert.equal(focusPicks([], new Map()).length, 0);
// 表示の%で並べる: 丸めると同値で小数表示になる行（37.6）より、整数表示の 38 が上
const tie = [{ ...item("t1", "10:00", [38, 37, 25, 0, 0, 0]), shown: ["37.6", "37.5", "25", "0", "0", "0"] }, { ...item("t2", "11:00", [38, 20, 20, 10, 6, 6]), shown: ["38", "20", "20", "10", "6", "6"] }];
assert.deepEqual(focusPicks(tie, new Map(), 2).map((r) => r.race_id), ["t2", "t1"], "表示 38 が 37.6 より上");
assert.equal(focusPicks(items, finish).length, 4, "既定は上位5件（4レースしか無ければ4件）");
console.log("verify-ai-prediction-today-focus: すべて通った");
