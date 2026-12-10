#!/usr/bin/env node
/**
 * 5号艇・6号艇アラートの朝の入力（scripts/ml/outer_alert/export.js）が、選手の履歴の RPC を8秒の制限に収まる人数ずつ呼ぶことを守る。
 * 2026-12-10 の本番の初回で、100人ずつの1回目が 8,201 ms かかり PostgREST の statement timeout（8秒）で落ちた。
 * 1回の時間はおおむね人数に比例するので、25人ずつ（見込み約2秒）を上限にする。DB・ネットワークは使わない。
 */
import assert from "node:assert/strict";
import { RPC_CHUNK, chunksOf } from "../ml/outer_alert/export.js";

assert.ok(Number.isInteger(RPC_CHUNK) && RPC_CHUNK >= 1, "RPC_CHUNK は1以上の整数");
assert.ok(RPC_CHUNK <= 25, `RPC_CHUNK=${RPC_CHUNK} は多すぎる（100人で 8,201 ms、8秒の制限）`);
// 1日に出る選手は多くて約1,000人。全員を回しても、1回あたりの人数は上限を超えない
const ids = Array.from({ length: 1000 }, (_, i) => 4000 + i);
const parts = chunksOf(ids, RPC_CHUNK);
assert.ok(parts.every((c) => c.length <= 25));
assert.equal(parts.flat().length, 1000);

console.log("verify-outer-alert-rpc-chunk: OK");
