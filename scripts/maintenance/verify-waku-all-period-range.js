#!/usr/bin/env node
/**
 * 枠別情報の全期間の行の初日が、取得の窓の初日と当サイトの記録の始まりの遅い方になることを守る
 *
 * 設計: docs/design/period-units/spec.md §5 の5（直書きの「2025/12〜」を値から出す）。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-waku-all-period-range.js
 */
import assert from "node:assert/strict";
import { allPeriodRange } from "../../src/pure/courseGridStats.js";

const REC = "2025-12-03";
const checks = [
  ["窓の初日が記録の始まりより前なら、記録の始まりから（切れた）", allPeriodRange({ recordFrom: REC, windowFrom: "2024-12-23" }), { from: REC, to: null, clipped: true, withYear: true }],
  ["窓の初日が記録の始まりより後なら、窓の初日から（切れない）", allPeriodRange({ recordFrom: REC, windowFrom: "2027-12-10" }), { from: "2027-12-10", to: null, clipped: false, withYear: true }],
  ["同じ日なら記録の始まりとして切れた扱い", allPeriodRange({ recordFrom: REC, windowFrom: REC }), { from: REC, to: null, clipped: true, withYear: true }],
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
  console.error(`verify-waku-all-period-range: ${failed} 件が食い違った`);
  process.exit(1);
}
console.log(`verify-waku-all-period-range: ${checks.length} 件 OK`);
