/**
 * verify-heavy-slot.js - 手元の verify:pr が重い処理の枠を取る判定（decideSlot、heavySlot.js）。
 * CI・既に枠の中（祖先が枠の pid）・枠の置き場を作れないときは素通し、それ以外は枠を取って再実行する。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { decideSlot } from "./heavySlot.js";

const base = { env: {}, slotPids: [], ancestors: [10, 5, 1], lockDirOk: true };

test("手元の既定は枠を取る", () => {
  assert.deepEqual(decideSlot(base), { wrap: true, reason: null });
});

test("他のセッションが枠を持っていても、自分の祖先でなければ取る", () => {
  assert.equal(decideSlot({ ...base, slotPids: [77, 88] }).wrap, true);
});

test("CI は素通し（CI=true も 1 も）", () => {
  for (const CI of ["true", "1"]) assert.equal(decideSlot({ ...base, env: { CI } }).wrap, false, CI);
  assert.equal(decideSlot({ ...base, env: { CI: "false" } }).wrap, true);
});

test("祖先が枠を持っていれば素通し（外から run-heavy.sh で包んだ場合の2重取りの詰まりを避ける）", () => {
  const d = decideSlot({ ...base, slotPids: [77, 5] });
  assert.deepEqual(d, { wrap: false, reason: null });
});

test("枠の置き場を作れなければ素通しにして理由を返す", () => {
  const d = decideSlot({ ...base, lockDirOk: false });
  assert.equal(d.wrap, false);
  assert.match(d.reason, /枠/);
});
