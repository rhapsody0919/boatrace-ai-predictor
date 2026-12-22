#!/usr/bin/env node
/**
 * 枠別情報の今期・前の期の行に添える集計した期間が、レースの日の期と当サイトの記録の始まりで正しく切れることを守る
 *
 * 設計: docs/design/period-units/spec.md（オーナー 2026-12-22）。#5459 のファン評価の P2
 * （前の期が記録の始まりで切れても出ない・2025-12〜2026-04 のレースで前の期が空の理由が出ない）。
 * 基準の日は JST（BOA-469）。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-waku-term-row-range.js
 */
import assert from "node:assert/strict";
import { termRowRange } from "../../src/pure/courseGridStats.js";

const REC = "2025-12-03";
const at = (iso) => new Date(`${iso}T12:00:00+09:00`);
const checks = [
  ["2026-09-26 の今期は 5/1〜、切れない", termRowRange("term", { now: at("2026-09-26"), recordFrom: REC }), { from: "2026-05-01", to: null, clipped: false }],
  ["2026-09-26 の前の期は記録の始まりで切れる", termRowRange("prevTerm", { now: at("2026-09-26"), recordFrom: REC }), { from: "2025-12-03", to: "2026-04-30", clipped: true }],
  ["2026-12-22 の前の期は 5/1〜10/31 で切れない", termRowRange("prevTerm", { now: at("2026-12-22"), recordFrom: REC }), { from: "2026-05-01", to: "2026-10-31", clipped: false }],
  ["2026-01-10 の今期は記録の始まりで切れる", termRowRange("term", { now: at("2026-01-10"), recordFrom: REC }), { from: "2025-12-03", to: null, clipped: true }],
  ["2026-01-10 の前の期は全部が記録の前", termRowRange("prevTerm", { now: at("2026-01-10"), recordFrom: REC }), { none: true }],
  ["境目 4/30 は前の期が 5/1〜10/31（2025）で全部が記録の前", termRowRange("prevTerm", { now: at("2026-04-30"), recordFrom: REC }), { none: true }],
  ["境目 5/1 は今期が 5/1〜", termRowRange("term", { now: at("2026-05-01"), recordFrom: REC }), { from: "2026-05-01", to: null, clipped: false }],
  // JST 11/1 の 0 時台は UTC では 10/31。UTC で日付を取ると前の期を1つ古く取る
  ["JST 11/1 00:30 の今期は 11/1〜", termRowRange("term", { now: new Date("2026-11-01T00:30:00+09:00"), recordFrom: REC }), { from: "2026-11-01", to: null, clipped: false }],
  ["当地などの行は範囲を出さない", termRowRange("local", { now: at("2026-09-26"), recordFrom: REC }), null],
  ["全期間の行は範囲を出さない", termRowRange("current", { now: at("2026-09-26"), recordFrom: REC }), null],
];
let failed = 0;
for (const [name, actual, expected] of checks) {
  try {
    assert.deepEqual(actual, expected);
    console.log(`OK: ${name}`);
  } catch {
    failed += 1;
    console.error(`NG: ${name}（期待 ${JSON.stringify(expected)}、実際 ${JSON.stringify(actual)}）`);
  }
}
if (failed) process.exit(1);
console.log(`verify-waku-term-row-range: OK（${checks.length}件）`);
