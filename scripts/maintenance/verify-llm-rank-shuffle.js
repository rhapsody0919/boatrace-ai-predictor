#!/usr/bin/env node
/**
 * コメント順位（AI）の評価の入力で、run1 と run2 の記号・並びの振り方が独立で、順位の出力の検査が並べ替えだけを通すこと
 *
 * 31倍の和の種では salt の1字違いで末尾の位置が 100% 一致し、再現性の関門が甘く出た（data-scientist 2026-12-13）。
 * 計画: docs/design/comment-ashi-rank/analysis/llm-rank-effect.md
 */
import assert from "node:assert/strict";
import { gateKeys, shuffled } from "../analysis/comment-ashi-rank/build-llm-input.js";
import { validOrder } from "../analysis/comment-ashi-rank/run-llm-rank.js";

const boats = [1, 2, 3, 4, 5, 6];
const keys = [];
for (const v of ["18", "10"]) for (let d = 1; d <= 200; d += 1) for (let r = 1; r <= 12; r += 1) keys.push(`${v}_2026-01-${String(d).padStart(3, "0")}_${r}`);

let samePos = 0;
let sameLast = 0;
let firstAtPos0 = 0;
for (const k of keys) {
  const a = shuffled(k, "run1", boats);
  const b = shuffled(k, "run2", boats);
  assert.deepEqual([...a].sort(), boats, "並べ替えでない");
  samePos += a.filter((x, i) => b[i] === x).length;
  sameLast += a[5] === b[5] ? 1 : 0;
  firstAtPos0 += a[0] === 1 ? 1 : 0;
}
const n = keys.length;
const near = (x, p, name) => assert.ok(Math.abs(x - p) < 0.02, `${name} が ${x.toFixed(3)}（独立なら ${p.toFixed(3)}）`);
near(samePos / (n * 6), 1 / 6, "run1 と run2 で同じ位置に来る割合");
near(sameLast / n, 1 / 6, "末尾の艇が run1 と run2 で一致する割合");
near(firstAtPos0 / n, 1 / 6, "1号艇が先頭に来る割合");
assert.deepEqual(shuffled("18_2026-01-01_1", "run1", boats), shuffled("18_2026-01-01_1", "run1", boats), "同じ鍵と salt で同じ並び");

assert.ok(validOrder(["B", "A", "C"], ["A", "B", "C"]));
assert.ok(!validOrder(["A", "A", "C"], ["A", "B", "C"]), "重複を通した");
assert.ok(!validOrder(["A", "B"], ["A", "B", "C"]), "欠けを通した");
assert.ok(!validOrder(null, ["A"]), "null を通した");

const labels = keys.filter((_, i) => i % 8 === 0).map((key) => ({ key, venue: key.slice(0, 2), n: 6 }));
const g = gateKeys(labels, 50);
assert.equal(g.length, 100, "場ごとに50件");
assert.deepEqual(gateKeys(labels, 50), g, "関門のレースは毎回同じ");
console.log(`verify-llm-rank-shuffle: OK（合成 ${n}R、同じ位置 ${(samePos / (n * 6)).toFixed(3)}）`);
