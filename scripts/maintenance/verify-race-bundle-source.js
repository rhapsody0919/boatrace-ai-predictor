// レース詳細の束（ADR-0122 決定5）の画面の受け口が、区間の中だけ束から答え、失敗の時に直読みへ一斉に戻らないことを守る
import assert from "node:assert/strict";
import { bundleKey } from "../../src/pure/raceBundle.js";
import { createRaceBundleSource } from "../../src/pure/raceBundleSource.js";

const URL_A = "http://s.invalid/rest/v1/t?select=a";
const URL_B = "http://s.invalid/rest/v1/u?select=a";
const entries = { [bundleKey("GET", URL_A)]: [200, [1]], [bundleKey("GET", URL_B)]: [500, null] };

// results は1本ごとの応答の並び。2本とも同じ並びを返す
function setup(results, rest) {
  const state = { clock: 0, requests: [], slept: [] };
  const queues = { first: [...results], rest: [...(rest ?? results)] };
  const source = createRaceBundleSource({
    request: async (id, part) => {
      state.requests.push(`${id}/${part}`);
      const next = queues[part].shift() ?? { status: null };
      return typeof next === "function" ? next() : next;
    },
    now: () => state.clock,
    sleep: async (ms) => state.slept.push(ms),
    random: () => 0,
  });
  return { source, state };
}

// 開く前は何も答えない
const { source, state } = setup([{ status: 200, entries }, { status: 200, entries }]);
assert.equal(await source.answer("GET", URL_A), null);
source.open("r1");
source.open("r1");
const ok = { status: 200, body: [1], upstreamFailure: false };
assert.deepEqual(await source.answer("GET", URL_A), ok);
assert.deepEqual(await source.answer("GET", URL_A), ok, "同じ読みの2回目に答えない");
assert.deepEqual(state.requests, ["r1/first", "r1/rest"]);
assert.equal(await source.answer("GET", "http://s.invalid/rest/v1/none"), null);
assert.equal(await source.answer("POST", URL_A), null, "書き込みに答えた");

// 失敗した読みは上流の印つき。少し後の読み直しは今の道へ
assert.deepEqual(await source.answer("GET", URL_B), { status: 500, body: null, upstreamFailure: true });
state.clock += 2500;
assert.equal(await source.answer("GET", URL_B), null);

// 区間を過ぎたら使わない。開き直すと取り直す
state.clock = 30_001;
assert.equal(await source.answer("GET", URL_A), null);
source.open("r1");
assert.deepEqual(await source.answer("GET", URL_A), ok);
assert.equal(state.requests.length, 4);
source.close();
assert.equal(await source.answer("GET", URL_A), null, "更新の後に束を使った");

// 403・404・500 は直に読み、そのタブでは取りにいかない
for (const status of [403, 404, 500]) {
  const t = setup([{ status }]);
  t.source.open("r1");
  assert.equal(await t.source.answer("GET", URL_A), null, `${status}`);
  t.source.open("r2");
  assert.deepEqual(t.state.requests, ["r1/first", "r1/rest"], `${status} の後に取りにいった`);
}

// ほかは間を置いて1回だけ取り直し、だめなら待っていた読みは失敗。直に読まない
for (const status of [429, 502, 503, 504, null]) {
  const t = setup([{ status }, { status }]);
  t.source.open("r1");
  assert.deepEqual(await t.source.answer("GET", URL_A), { status: 503, body: null, upstreamFailure: true }, `${status}`);
  assert.equal(t.state.requests.length, 4);
  assert.deepEqual(t.state.slept, [3000, 3000]);
  // 直後に出た別の読みも直に読まない。同じ読みの読み直しは少し後に今の道へ
  assert.equal((await t.source.answer("GET", URL_B))?.status, 503);
  t.state.clock += 2500;
  assert.equal(await t.source.answer("GET", URL_A), null, "読み直しまで失敗にした");
  t.state.clock += 10_000;
  assert.equal(await t.source.answer("GET", "http://s.invalid/rest/v1/later"), null, "いつまでも失敗にした");
}
const again = setup([{ status: 503 }, { status: 200, entries }]);
again.source.open("r1");
assert.deepEqual(await again.source.answer("GET", URL_A), ok);

// 1本目にある読みは、2本目を待たずに答える。2本目にしか無い読みは待つ
let release;
const slow = () => new Promise((resolve) => (release = () => resolve({ status: 200, entries: { [bundleKey("GET", URL_B)]: [200, [2]] } })));
const split = setup([{ status: 200, entries: { [bundleKey("GET", URL_A)]: [200, [1]] } }], [slow]);
split.source.open("r1");
assert.deepEqual(await split.source.answer("GET", URL_A), ok);
const later = split.source.answer("GET", URL_B);
release();
assert.deepEqual(await later, { status: 200, body: [2], upstreamFailure: false });

// 片方だけ取れないとき: 取れた方の読みは答え、無い読みは失敗
const half = setup([{ status: 200, entries }], [{ status: 503 }, { status: 503 }]);
half.source.open("r1");
const [found, missing] = await Promise.all([half.source.answer("GET", URL_A), half.source.answer("GET", "http://s.invalid/rest/v1/none")]);
assert.deepEqual(found, ok);
assert.equal(missing?.status, 503);

// 待つ間に閉じたら答えない
const closed = setup([{ status: 200, entries }]);
closed.source.open("r1");
const pending = closed.source.answer("GET", URL_A);
closed.source.close();
assert.equal(await pending, null);

console.log("OK: 束の画面の受け口");
