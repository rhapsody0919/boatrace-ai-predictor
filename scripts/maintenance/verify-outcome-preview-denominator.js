#!/usr/bin/env node
/**
 * AI予想タブの出目分布の参考表の分母が、同じ表のその号艇の全組の回数の和（分析ツールの M レース）で、全レースの分母へ黙って戻らないこと（boatWinsOf・patternRate、definition-unify E-14）。
 */
import assert from "node:assert/strict";
import { boatWinsOf, patternRate } from "../../src/pure/outcomePreview.js";

const patterns = Array.from({ length: 14 }, (_, i) => ({ count: 14 - i, probability: 0.5 }));
// 上位10件に切る前の全組の和（14+13+…+1＝105）
assert.equal(boatWinsOf(patterns), 105);
assert.notEqual(boatWinsOf(patterns.slice(0, 10)), 105, "切った後で取ると和が小さくなる（率が上に偏る）");
// 内訳の合計は100%
const sum = patterns.reduce((s, p) => s + patternRate(p, boatWinsOf(patterns)), 0);
assert.ok(Math.abs(sum - 100) < 1e-9);
// 分母が無いときは null（会場の全レースの分母の probability へ戻さない）
assert.equal(boatWinsOf([]), null);
assert.equal(boatWinsOf(null), null);
assert.equal(boatWinsOf([{ count: 0 }]), null);
assert.equal(patternRate({ count: 3, probability: 1.2 }, null), null);
assert.equal(patternRate({ count: 3 }, 60), 5);

console.log("verify-outcome-preview-denominator: OK");
