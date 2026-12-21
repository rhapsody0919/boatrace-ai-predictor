#!/usr/bin/env node
/**
 * /my の部品の「画面に入ったら取る」（判定は src/pure/fetchOnEnter.js、見張りは src/hooks/useFetchOnEnter.js）が、入るまで取らず、入ったら1回だけ取り、
 * IntersectionObserver の無い環境では見えている扱いで取り、やめる関数で見張りを外すかを、偽の Observer で呼んで守る。
 *
 *   node scripts/maintenance/verify-fetch-on-enter.js
 */
import assert from "node:assert/strict";
import { ENTER_ROOT_MARGIN, hasEntered } from "../../src/pure/fetchOnEnter.js";
import { canObserveEnter, watchEnter } from "../../src/hooks/useFetchOnEnter.js";

class FakeIO {
  static last = null;
  constructor(cb, opts) { this.cb = cb; this.opts = opts; this.disconnected = 0; this.observed = []; FakeIO.last = this; }
  observe(el) { this.observed.push(el); }
  disconnect() { this.disconnected += 1; }
  fire(isIntersecting) { this.cb([{ isIntersecting }]); }
}
const el = {};

// 判定の純関数
assert.equal(ENTER_ROOT_MARGIN, "200px 0px");
assert.equal(hasEntered([{ isIntersecting: false }, { isIntersecting: true }]), true);
assert.equal(hasEntered([{ isIntersecting: false }]), false);
assert.equal(hasEntered([]), false);
assert.equal(hasEntered(undefined), false);

// 判定の純関数
assert.equal(ENTER_ROOT_MARGIN, "200px 0px");
assert.equal(hasEntered([{ isIntersecting: false }, { isIntersecting: true }]), true);
assert.equal(hasEntered([{ isIntersecting: false }]), false);
assert.equal(hasEntered([]), false);
assert.equal(hasEntered(undefined), false);

// 入るまで取らない。入ったら1回だけ、見張りを外す。再び入っても呼ばない
let calls = 0;
const stop = watchEnter(el, () => { calls += 1; }, { ObserverImpl: FakeIO });
const io = FakeIO.last;
assert.deepEqual(io.observed, [el]);
assert.equal(calls, 0, "observe しただけでは取らない");
io.fire(false);
assert.equal(calls, 0, "画面の外では取らない");
io.fire(true);
assert.equal(calls, 1);
assert.equal(io.disconnected, 1);
io.fire(true);
assert.equal(calls, 1, "2回目に入っても取り直さない（自動の取り直しを足さない）");

// rootMargin は既定で少し先（上下）、指定で変えられる
assert.equal(io.opts.rootMargin, "200px 0px");
watchEnter(el, () => {}, { ObserverImpl: FakeIO, rootMargin: "0px" });
assert.equal(FakeIO.last.opts.rootMargin, "0px");

// 入る前にやめたら見張りを外し、取らない
let late = 0;
const stop2 = watchEnter(el, () => { late += 1; }, { ObserverImpl: FakeIO });
const io2 = FakeIO.last;
stop2();
assert.equal(io2.disconnected, 1);
assert.equal(late, 0);

// 要素が無ければ何もしない
let none = 0;
watchEnter(null, () => { none += 1; }, { ObserverImpl: FakeIO });
assert.equal(none, 0);

// Observer が無い環境は見えている扱い（globalThis にも無いので既定の解決でも同じ）
let fallback = 0;
watchEnter(el, () => { fallback += 1; });
assert.equal(typeof IntersectionObserver, "undefined");
assert.equal(fallback, 1, "Observer が無ければ即、取る");
assert.equal(canObserveEnter(), false);
assert.equal(canObserveEnter(FakeIO), true);
void stop;

console.log("✅ verify-fetch-on-enter: 入るまで取らず・1回だけ・Observer 無しは即・やめると外す");
