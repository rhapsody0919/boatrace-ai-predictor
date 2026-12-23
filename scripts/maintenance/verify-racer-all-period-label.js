#!/usr/bin/env node
/**
 * 選手ページの全期間の札の初日が、取得の窓（730日前）と当サイトの記録の始まりの遅い方になることを守る
 *
 * 設計: docs/design/period-units/spec.md §5 の5（選手ページの直書きの「2025/12〜」を値から出す）。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-racer-all-period-label.js
 */
import assert from "node:assert/strict";
import { racerAllPeriodLabel } from "../../src/pure/racerHistoryWindow.js";

const REC = "2025-12-03";
// 正午（UTC）に置き、730日前の日付が時差でずれないようにする
const at = (iso) => new Date(`${iso}T12:00:00Z`);
const checks = [
  ["窓の初日が記録の始まりより前なら、記録の始まりの日", racerAllPeriodLabel({ recordFrom: REC, now: at("2026-12-23") }), { tag: "2025/12/3〜", since: "2025年12月3日以降" }],
  ["窓の初日が記録の始まりより後なら、窓の初日（730日前）", racerAllPeriodLabel({ recordFrom: REC, now: at("2028-01-10") }), { tag: "2026/1/10〜", since: "2026年1月10日以降" }],
];
let failed = 0;
for (const [name, actual, expected] of checks) {
  try {
    assert.deepEqual(actual, expected);
    console.log(`OK   ${name}`);
  } catch {
    failed += 1;
    console.error(`NG   ${name}: ${JSON.stringify(actual)} ≠ ${JSON.stringify(expected)}`);
  }
}
if (failed > 0) {
  console.error(`verify-racer-all-period-label: ${failed} 件が食い違った`);
  process.exit(1);
}
console.log(`verify-racer-all-period-label: ${checks.length} 件 OK`);
