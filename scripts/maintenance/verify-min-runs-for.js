#!/usr/bin/env node
/**
 * 率を灰にする走数の境 src/pure/minRunsFor.js の回帰テスト（測った指標は表の値・測っていない指標は 30走・率を出さない下限は 10走）。
 * 規則と根拠は docs/design/racer-period-stats/analysis/display-scope.md と
 * docs/design/course-grid-six-boats/analysis/nigashi-makurare.md。DB 接続は不要。
 *
 * 守ること:
 *   - コース別の1着率は 6艇の表（SIX_BOAT_WARN_ENTRIES）と同じ 10・30・30・30・42・67
 *   - 決まり手の率は被まくられ 14・被差し 24・逃がし 171（コースを渡しても変わらない）
 *   - 測っていない指標・未知のコースは既定の 30（ST・モーター・回収率・進入の分布は触らない）
 *   - Object のプロトタイプの名前（toString 等）を指標に渡しても 30 に落ちる
 */
import assert from "node:assert/strict";
import { minRunsFor, RATE_MIN_RUNS, DEFAULT_MIN_RUNS } from "../../src/pure/minRunsFor.js";
import { SIX_BOAT_WARN_ENTRIES } from "../../src/pure/sixBoatCourseStats.js";

const tests = [];
const test = (name, run) => tests.push({ name, run });

test("コース別の1着率は 6艇の表と同じ", () => {
  for (const c of [1, 2, 3, 4, 5, 6]) assert.equal(minRunsFor("firstRate", c), SIX_BOAT_WARN_ENTRIES[c]);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((c) => minRunsFor("firstRate", c)), [10, 30, 30, 30, 42, 67]);
});

test("コース別の2連率は 12・19・19・19・22・30", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((c) => minRunsFor("top2Rate", c)), [12, 19, 19, 19, 22, 30]);
});

test("決まり手の率はコースを問わず 被まくられ14・被差し24・逃がし171", () => {
  assert.equal(minRunsFor("makurare", 1), 14);
  assert.equal(minRunsFor("sashi", 1), 24);
  assert.equal(minRunsFor("nigashi", 2), 171);
  assert.equal(minRunsFor("nigashi"), 171);
});

test("測っていない指標は 30走", () => {
  for (const m of ["avgSt", "motor2Rate", "recoveryRate", "entryShare", "未知"]) {
    assert.equal(minRunsFor(m, 1), 30, m);
  }
});

test("コース別の指標でコースが無い・範囲外なら 30走", () => {
  assert.equal(minRunsFor("firstRate"), DEFAULT_MIN_RUNS);
  assert.equal(minRunsFor("firstRate", 7), DEFAULT_MIN_RUNS);
  assert.equal(minRunsFor("top2Rate", 0), DEFAULT_MIN_RUNS);
});

test("プロトタイプの名前を指標に渡しても 30走", () => {
  for (const m of ["toString", "constructor", "hasOwnProperty", "__proto__"]) {
    assert.equal(minRunsFor(m, 1), 30, m);
  }
});

test("率を出さず走数だけにする下限は 10走、既定は 30走", () => {
  assert.equal(RATE_MIN_RUNS, 10);
  assert.equal(DEFAULT_MIN_RUNS, 30);
});

let failures = 0;
for (const { name, run } of tests) {
  try {
    run();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures++;
    console.error(`FAIL ${name}: ${String(error.message).replace(/\s+/g, " ")}`);
  }
}
console.log(`${tests.length - failures}/${tests.length} PASS`);
if (failures > 0) process.exitCode = 1;
