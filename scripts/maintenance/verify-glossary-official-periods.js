#!/usr/bin/env node
/**
 * 思考アシストの用語のシートの「期間:」の行が、公式の出走表の値（全国勝率・当地勝率・モーター2連率）と万舟の割合の箱にも出ること（M2、plan.md §14）。
 * DB 接続は不要（純関数に用語を渡す）。
 *
 * 守ること:
 *   - 全国勝率は節の初日の月を含む6か月の窓、当地勝率は前々年の1月1日からの窓、モーター2連率は使い始めから（今節の前まで）
 *   - 万舟は全国・級の並び・類似レースと同じ過去レースの期間（POOL）
 *   - 今日の値（展示・前検タイム）と定義だけの語（合成オッズ）には期間を付けない
 */
import assert from "node:assert/strict";
import { glossaryPeriod, POOL } from "../../src/data/glossaryPeriods.js";

assert.match(glossaryPeriod("全国勝率"), /^期間: 節の初日の月を含む6か月/);
assert.match(glossaryPeriod("当地勝率"), /^期間: 節の初日の年の前々年の1月1日から今節の前まで$/);
assert.match(glossaryPeriod("モーター2連率"), /^期間: そのモーターを使い始めて/);
assert.equal(glossaryPeriod("万舟"), POOL);
for (const today of ["展示", "展示ST", "前検タイム", "合成オッズ", "級"]) {
  assert.equal(glossaryPeriod(today), undefined, `${today} に期間を付けない`);
}
console.log("verify-glossary-official-periods: OK");
