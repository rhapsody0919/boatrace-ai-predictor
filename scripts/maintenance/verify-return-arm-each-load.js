#!/usr/bin/env node
/**
 * 案内の組 return_arm（ユーザー範囲）を、開始の時だけでなく読み込みの最初のページ表示のたびに付け直すことを照らす。
 *
 * 1. 効きの記録がある端末は、読み込みの最初のページ表示で、return_effect より前に return_arm を set する
 * 2. 記録の窓を閉じた（done）後の読み込みでも付ける（組ごとの守りの指標を後の日も読めるように）
 * 3. 同じ読み込みの2回目のページ表示では付け直さない
 * 4. 記録が無い・壊れている・gtag が無い（Cookie に同意していない）ときは付けない
 *
 *   node scripts/maintenance/verify-return-arm-each-load.js
 */
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  key: (i) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
};
globalThis.window = { location: { origin: "https://example.test" } };

const { RETURN_EFFECT_KEY } = await import("../../src/pure/returnReason.js");
const { setReturnArm, trackPageView } = await import("../../src/utils/analytics.js");

const calls = [];
const arms = () => calls.filter((c) => c[0] === "set" && c[2]?.return_arm).map((c) => c[2].return_arm);
const record = (arm, done, start = "2026-12-01") => JSON.stringify({ v: 1, start, arm, done });

// 4. gtag が無ければ付けない
store.set(RETURN_EFFECT_KEY, record("on", false));
setReturnArm();
assert.equal(calls.length, 0, "gtag が無ければ付けない");

globalThis.window.gtag = (...a) => calls.push(a);

// 1. 記録があれば付ける
setReturnArm();
assert.deepEqual(arms(), ["on"]);

// 2. 窓を閉じた後も付ける
calls.length = 0;
store.set(RETURN_EFFECT_KEY, record("off", true, "2026-11-01"));
setReturnArm();
assert.deepEqual(arms(), ["off"], "窓を閉じた後も付ける");

// 4. 記録が無い・壊れているときは付けない
for (const raw of [null, "{", record("x", false)]) {
  calls.length = 0;
  if (raw === null) store.delete(RETURN_EFFECT_KEY);
  else store.set(RETURN_EFFECT_KEY, raw);
  setReturnArm();
  assert.deepEqual(arms(), [], `記録 ${raw} では付けない`);
}

// 1・3. 読み込みの最初のページ表示の経路: return_effect より前に付け、2回目のページ表示では付けない
calls.length = 0;
const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
store.set(RETURN_EFFECT_KEY, record("on", false, yesterday));
trackPageView("/");
const armAt = calls.findIndex((c) => c[0] === "set" && c[2]?.return_arm === "on");
const effectAt = calls.findIndex((c) => c[0] === "event" && c[1] === "return_effect");
assert.ok(armAt >= 0, "最初のページ表示で return_arm を付ける");
assert.ok(effectAt > armAt, "return_effect より前に付ける");
calls.length = 0;
trackPageView("/about");
assert.deepEqual(arms(), [], "同じ読み込みの2回目では付け直さない");

console.log("verify-return-arm-each-load: OK");
