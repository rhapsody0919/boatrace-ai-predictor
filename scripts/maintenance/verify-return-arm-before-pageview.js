#!/usr/bin/env node
/**
 * 案内の組 return_arm を、読み込みの最初の page_view を送る前に付け、その読み込みで1回だけ付けることを照らす。
 *
 * GA4 がユーザー範囲の値をイベントの時点で報告する場合、page_view の後に付けると、各読み込みの最初のページに組が付かず、
 * 組ごとのページ数（守りの指標）が少なく出る（docs/design/ga4-events-daily/db-draft.md の範囲外の指摘）。
 *
 *   node scripts/maintenance/verify-return-arm-before-pageview.js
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
const calls = [];
globalThis.window = { location: { origin: "https://example.test" }, gtag: (...a) => calls.push(a) };

const { RETURN_EFFECT_KEY } = await import("../../src/pure/returnReason.js");
const { trackPageView } = await import("../../src/utils/analytics.js");

const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
store.set(RETURN_EFFECT_KEY, JSON.stringify({ v: 1, start: yesterday, arm: "off", done: false }));

trackPageView("/");
const isArm = (c) => c[0] === "set" && c[2]?.return_arm;
const armAt = calls.findIndex(isArm);
const pageViewAt = calls.findIndex((c) => c[0] === "event" && c[1] === "page_view");
assert.ok(pageViewAt >= 0, "page_view を送る");
assert.ok(armAt >= 0 && armAt < pageViewAt, "最初の page_view より前に return_arm を付ける");
assert.equal(calls.filter(isArm).length, 1, "1つの読み込みで付けるのは1回");
assert.equal(calls[armAt][2].return_arm, "off");

calls.length = 0;
trackPageView("/about");
assert.equal(calls.filter(isArm).length, 0, "2回目のページ表示では付け直さない");

console.log("verify-return-arm-before-pageview: OK");
