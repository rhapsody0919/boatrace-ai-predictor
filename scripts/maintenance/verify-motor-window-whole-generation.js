#!/usr/bin/env node
/**
 * モーターの期間の計算 motorWindowFrom が、days=null で「入れ替えから全部」を返し、日数の窓（90・30日）は前のまま動くことを守る。
 *
 * オーナー 2026-11-29（docs/design/definition-unify/windows-inventory.md §9 Q1）: 自社のモーター2連率・3連率・
 * 機力指数は「入れ替えから前のレースまで全部」を数える。画面の呼び出しを null に替える PR の前に、計算の口だけを足す。
 * DB・通信なし。
 */
import assert from "node:assert/strict";
import { motorWindowFrom } from "../../src/utils/motorPowerIndex.js";

// 1. days=null は使用開始日から（基準日がいつでも同じ）
for (const base of ["2026-04-13", "2026-08-01", "2027-03-31"]) {
  assert.deepEqual(motorWindowFrom("2026-04-12", null, base), {
    since: "2026-04-12",
    generationStart: "2026-04-12",
    clippedByGeneration: true,
  });
}

// 2. 使用開始日が分からなければ、days=null でも集計しない
assert.deepEqual(motorWindowFrom(null, null, "2026-11-29"), {
  since: null,
  generationStart: null,
  clippedByGeneration: false,
});

// 3. 日数の窓は前のまま（入れ替えから90日を過ぎたら基準日−90日、以内なら使用開始日）
assert.deepEqual(motorWindowFrom("2026-04-12", 90, "2026-11-29"), {
  since: "2026-08-31",
  generationStart: "2026-04-12",
  clippedByGeneration: false,
});
assert.deepEqual(motorWindowFrom("2026-10-01", 90, "2026-11-29"), {
  since: "2026-10-01",
  generationStart: "2026-10-01",
  clippedByGeneration: true,
});

// 4. 入れ替えから90日を過ぎた基では、null の窓が90日の窓より前から始まる（数える走が増える）
assert.ok(
  motorWindowFrom("2026-04-12", null, "2026-11-29").since <
    motorWindowFrom("2026-04-12", 90, "2026-11-29").since,
);

console.log("OK: motorWindowFrom の days=null（入れ替えから全部）と日数の窓");
