#!/usr/bin/env node
/**
 * /my の組 my_user を、読み込みの最初の page_view の前に1回付け、/my を初めて開いた・窓の中で足した時にその場で付け直すことを照らす。
 *
 * 付け忘れると、各読み込みの最初のページや、同じ読み込みで続く /my のイベントが none（または未設定）で送られ、
 * spec §6 の (b)（none を暦の対照に使う）に /my を使った端末が混ざる（docs/design/my-dashboard/spec.md §6）。
 *
 *   node scripts/maintenance/verify-my-user-before-pageview.js
 */
import assert from "node:assert/strict";

// 端末の保存と gtag の作り物（読み込みの最初の処理が key・length も読む）
const store = new Map();
const calls = [];
Object.assign(globalThis, {
  localStorage: {
    getItem(k) {
      return store.get(k) ?? null;
    },
    setItem(k, v) {
      store.set(k, `${v}`);
    },
    removeItem(k) {
      store.delete(k);
    },
    key(i) {
      return Array.from(store.keys())[i] ?? null;
    },
    get length() {
      return store.size;
    },
  },
  window: { gtag: (...a) => calls.push(a), location: { origin: "https://example.test" } },
});

const { MY_EFFECT_KEY, myUserOf } = await import("../../src/pure/myEffect.js");
const { trackPageView, trackMyEffect } = await import("../../src/utils/analytics.js");

const userOf = (c) => (c[0] === "set" && c[1] === "user_properties" ? c[2]?.my_user : undefined);
const sets = () => calls.map(userOf).filter((v) => v !== undefined);

// 純関数: 無い・壊れた → none、開いた → opened、窓の中で足した → added
assert.equal(myUserOf(null), "none");
assert.equal(myUserOf("{"), "none");
const rec = { v: 1, start: "2026-12-01", before: 2, entry: "header", added: false, after: [], done: false };
assert.equal(myUserOf(JSON.stringify(rec)), "opened");
assert.equal(myUserOf(JSON.stringify({ ...rec, added: true, done: true })), "added");

// 記録の無い端末: 最初の page_view より前に none を1回付け、2回目のページ表示では付けない
trackPageView("/");
const firstAt = calls.findIndex((c) => userOf(c) !== undefined);
const pageViewAt = calls.findIndex((c) => c[0] === "event" && c[1] === "page_view");
assert.ok(pageViewAt >= 0, "page_view を送る");
assert.ok(firstAt >= 0 && firstAt < pageViewAt, "最初の page_view より前に my_user を付ける");
assert.deepEqual(sets(), ["none"], "1つの読み込みで付けるのは1回、記録が無ければ none");
calls.length = 0;
trackPageView("/about");
assert.deepEqual(sets(), [], "2回目のページ表示では付け直さない");

// 同じ読み込みで /my を初めて開く → opened、窓の中で足す → added。変わらなければ付けない
const now = new Date("2026-12-06T03:00:00Z");
trackMyEffect("open", { entry: "header", now });
assert.deepEqual(sets(), ["opened"], "初めて開いたらその場で opened");
trackMyEffect("open", { entry: "header", now });
trackMyEffect("add", { now });
trackMyEffect("add", { now });
assert.deepEqual(sets(), ["opened", "added"], "足したら1回だけ added、変わらない時は付けない");
assert.equal(myUserOf(store.get(MY_EFFECT_KEY)), "added");

console.log("verify-my-user-before-pageview: OK");
