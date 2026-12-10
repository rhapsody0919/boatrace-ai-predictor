#!/usr/bin/env node
/**
 * 5号艇・6号艇アラートの朝の入力（export.js の callInChunks）が、RPC の時間切れを同じ組で1回呼び直し、なお切れたら割り、1人で2回切れたら throw することを守る。
 * 2026-12-10 の手の起動で 100人の1回目が statement timeout で落ちた。冷えたページは2回目で温まる（claude_ro の実行計画で 5,369 ms → 237 ms）。
 * 偽の call で順と結果を見る。DB・ネットワークは使わない。
 */
import assert from "node:assert/strict";
import { callInChunks } from "../ml/outer_alert/export.js";

const TIMEOUT = { message: "canceling statement due to statement timeout" };

/** 組ごとの失敗を台本で返す偽の call（台本に無い組・回は成功し、data に組を返す） */
const fakeCall = (script) => {
  const calls = [];
  const call = async (ids) => {
    const key = ids.join(",");
    const n = calls.filter((c) => c === key).length;
    calls.push(key);
    const err = script[key]?.[n];
    return err ? { data: null, error: err } : { data: ids, error: null };
  };
  return { calls, call };
};

// 失敗が無ければ組ごとに1回ずつ、順を保つ
{
  const f = fakeCall({});
  const r = await callInChunks([[1, 2], [3]], f.call);
  assert.deepEqual(f.calls, ["1,2", "3"]);
  assert.deepEqual(r.parts, [[1, 2], [3]]);
}

// 1回目だけ時間切れ → 同じ組で呼び直して通る（割らない）
{
  const f = fakeCall({ "1,2,3,4": [TIMEOUT] });
  const r = await callInChunks([[1, 2, 3, 4], [5]], f.call);
  assert.deepEqual(f.calls, ["1,2,3,4", "1,2,3,4", "5"]);
  assert.deepEqual(r.parts, [[1, 2, 3, 4], [5]]);
  assert.match(r.log[0], /呼び直す/);
}

// 2回とも時間切れ → 半分に割り、割った組はまた1回呼び直せる。返りは人の順を保つ
{
  const f = fakeCall({ "1,2,3": [TIMEOUT, TIMEOUT], "1,2": [TIMEOUT] });
  const r = await callInChunks([[1, 2, 3]], f.call);
  assert.deepEqual(f.calls, ["1,2,3", "1,2,3", "1,2", "1,2", "3"]);
  assert.deepEqual(r.parts, [[1, 2], [3]]);
}

// 1人で2回切れたら throw
{
  const f = fakeCall({ 7: [TIMEOUT, TIMEOUT] });
  await assert.rejects(callInChunks([[7]], f.call), /1人.*statement timeout/);
  assert.deepEqual(f.calls, ["7", "7"]);
}

// 時間切れ以外の失敗は呼び直さず throw
{
  const f = fakeCall({ "1,2": [{ message: "permission denied for function" }] });
  await assert.rejects(callInChunks([[1, 2]], f.call), /permission denied/);
  assert.deepEqual(f.calls, ["1,2"]);
}

console.log("verify-outer-alert-rpc-retry: OK");
