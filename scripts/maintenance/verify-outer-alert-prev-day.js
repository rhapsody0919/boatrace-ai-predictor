#!/usr/bin/env node
/**
 * 5号艇・6号艇アラートの朝の関門に渡す前日の数（export.js の countPrevDay）が、中止のレースを結果の欠けに数えず、開催したレースの欠けは数えることを守る。
 * 2027-01-01 は180Rのうち36Rが中止で、翌朝の関門（結果のある割合 0.9 以上）が 0.8 で止まり、アラートが1行も出なかった。
 */
import assert from "node:assert/strict";
import { countPrevDay } from "../ml/outer_alert/export.js";

const ids = Array.from({ length: 180 }, (_, i) => `2027-01-01-${String(i).padStart(3, "0")}`);
const facts = (hasResult) => ids.map((race_id, i) => ({ race_id, has_result: hasResult(i) }));
const races = (statusOf) => ids.map((race_id, i) => ({ race_id, cancellation_status: statusOf(i) }));

// 1/1 の形: 36R が中止、残りの144Rは結果あり
assert.deepEqual(countPrevDay(facts((i) => i >= 36), races((i) => (i < 36 ? "confirmed" : null))), { races: 144, has_result: 144 });
// 中止でない欠けは、今までどおり欠けに数える
assert.deepEqual(countPrevDay(facts((i) => i >= 36), races(() => null)), { races: 180, has_result: 144 });
// 確定の前（tentative）は中止と決めず、欠けに数える
assert.deepEqual(countPrevDay(facts((i) => i >= 36), races(() => "tentative")), { races: 180, has_result: 144 });
// 中止の印があっても結果があれば、開催したレースに数える
assert.deepEqual(countPrevDay(facts(() => true), races((i) => (i < 36 ? "confirmed" : null))), { races: 180, has_result: 180 });
// races に行が無いレースは欠けに数える
assert.deepEqual(countPrevDay(facts((i) => i >= 36), []), { races: 180, has_result: 144 });

console.log("OK: アラートの前日の数は、中止を結果の欠けに数えない");
