// レース詳細の束（ADR-0122）で、口が混んだ時は短く順番を待たせ、あふれた分だけを返し、画面は混雑の 503 だけを直読みにすることを守る
import assert from "node:assert/strict";
import { createRaceBundleHandler, MAX_BUILDS, MAX_QUEUE, QUEUE_WAIT_MS } from "../../api/_lib/raceBundleHandler.js";
import { bundleKey, classifyBundleStatus } from "../../src/pure/raceBundle.js";
import { createRaceBundleSource } from "../../src/pure/raceBundleSource.js";

console.warn = console.error = () => {};
const tick = () => new Promise((resolve) => setImmediate(resolve));
let clock = 0;
let next = {};
const gates = [];
const handler = (options = {}) =>
  createRaceBundleHandler({
    today: () => "2026-03-02",
    now: () => clock,
    build: async () => {
      await new Promise((resolve) => gates.push(resolve));
      return { reads: new Map(), refused: [], timedOut: false, failed: false, error: null, ...next };
    },
    ...options,
  });
const get = (handle, n) => handle("GET", `?race_id=2026-02-${String(n).padStart(2, "0")}-12-01&part=first`, "http://localhost:1");
const open = async () => {
  while (gates.length) {
    gates.shift()();
    await tick();
  }
};
const busy = { status: 503, cache: "no-store", body: '{"code":"BUSY"}' };

// 上限を越えた分は待ち、空いた順に作る。待ちが一杯なら、すぐ混雑の 503
assert.ok(QUEUE_WAIT_MS + 8_000 < 12_000, "待ちと作成の打ち切りの合計が、画面の打ち切りを越える");
let handle = handler();
const all = Array.from({ length: MAX_BUILDS + MAX_QUEUE }, (_, i) => get(handle, i + 1));
assert.deepEqual(await get(handle, 27), busy);
await tick();
assert.equal(gates.length, MAX_BUILDS, "上限を越えて作っている");
await open();
assert.ok((await Promise.all(all)).every((r) => r.status === 200), "待った束が作られない");
const after = get(handle, 28);
await tick();
assert.equal(gates.length, 1, "空きが戻らない");
await open();
await after;

// 待ち切れなければ混雑の 503。待ちの列から外れ、後で作らない
handle = handler({ waitMs: 20 });
const running = Array.from({ length: MAX_BUILDS }, (_, i) => get(handle, i + 1));
assert.deepEqual(await get(handle, 9), busy);
await tick();
await open();
await Promise.all(running);
await tick();
assert.equal(gates.length, 0, "諦めた束を後で作った");

// DB の読みが失敗した直後のあふれは、混雑の印を付けない（画面を直読みへ戻さない）
for (const state of [
  { reads: new Map([["k", { status: 500, text: "" }]]) },
  { timedOut: true },
  { error: new Error("x"), timedOut: true },
  { error: Object.assign(new Error("x"), { code: "PREDICTIONS_FAILED" }) },
]) {
  clock += 60_000;
  handle = handler({ maxQueue: 0 });
  next = state;
  const first = get(handle, 1);
  await tick();
  await open();
  await first;
  next = {};
  const held = Array.from({ length: MAX_BUILDS }, (_, i) => get(handle, i + 2));
  assert.deepEqual(await get(handle, 20), { status: 503, cache: "no-store" }, JSON.stringify(state));
  clock += 11_000;
  assert.deepEqual(await get(handle, 21), busy, "弱いと覚え続けた");
  await tick();
  await open();
  await Promise.all(held);
}

// 画面: 混雑の 503 は取り直さず直に読み、タブは切らない。ほかの 503 は今までどおり
assert.equal(classifyBundleStatus(503, "BUSY"), "busy");
assert.equal(classifyBundleStatus(503), "retry");
assert.equal(classifyBundleStatus(502, "BUSY"), "retry");
const url = "http://s.invalid/rest/v1/t?select=a";
const requests = [];
const slept = [];
let reply = { status: 503, code: "BUSY" };
const source = createRaceBundleSource({
  request: async (id) => {
    requests.push(id);
    return reply;
  },
  now: () => 0,
  sleep: async (ms) => slept.push(ms),
  random: () => 0,
});
source.open("r1");
assert.equal(await source.answer("GET", url), null, "混雑を失敗にした");
assert.equal(slept.length, 0, "混雑で取り直した");
reply = { status: 200, entries: { [bundleKey("GET", url)]: [200, [1]] } };
source.open("r2");
assert.deepEqual(await source.answer("GET", url), { status: 200, body: [1], upstreamFailure: false }, "混雑の後に束を取らない");
assert.equal(requests.length, 4);
reply = { status: 503 };
source.open("r3");
assert.equal((await source.answer("GET", url))?.status, 503);
assert.equal(slept.length, 2);

console.log("OK: 束の順番待ちと混雑の扱い");
process.exit(0);
