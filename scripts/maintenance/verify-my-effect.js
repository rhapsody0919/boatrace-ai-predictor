#!/usr/bin/env node
/**
 * /my の効きの記録（my_effect_start・my_effect、docs/design/my-dashboard/spec.md §6）の前後の日数・組・送る日・同意の守りを照らす。
 *
 * 1. 初めて /my を開いた日 i に1回だけ my_effect_start（前＝i-6〜i-1 の来た日数、今日は数えない）。記録が残る間は2回目を送らない
 * 2. 後＝i+1〜i+6 に来た日（同じ日は1回）。visit-days が消えても自分の記録で数える
 * 3. i〜i+6 に足せば added、開いただけは opened。i+7 以降に足しても組は変えない
 * 4. i+7〜i+13 の最初の来訪で my_effect を1回。i+14 以降は送らずに閉じる
 * 5. 壊れた記録は書き換えず、送らない
 * 6. gtag が無い（Cookie に同意していない）ときは保存も送信もしない。trackPageView の最初の1回だけが来訪を記録する
 *
 *   node scripts/maintenance/verify-my-effect.js
 */
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
globalThis.sessionStorage = { getItem: () => "1", setItem: () => {} };
globalThis.window = { location: { origin: "https://example.test" } };
const sent = [];

const { MY_EFFECT_KEY, parseMyEffect, openMyEffect, addMyEffect, visitMyEffect } = await import("../../src/pure/myEffect.js");
const { trackMyEffect, trackPageView } = await import("../../src/utils/analytics.js");
const { VISIT_DAYS_KEY } = await import("../../src/pure/visitDays.js");
const { getDaysAgoJST } = await import("../../src/pure/jstDate.js");

assert.equal(MY_EFFECT_KEY, "boatai-user:my-effect", "効きの記録の保存の名前が変わっている（boatai: はキャッシュの全削除で消える）");

const I = "2026-12-10";
const day = (n) => new Date(Date.parse(`${I}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const str = (r) => JSON.stringify(r.state);

// 1. 開いた日
const visits = JSON.stringify([day(-7), day(-5), day(-2), day(-1), day(0)]);
let r = openMyEffect(null, { today: I, visitDaysRaw: visits, entry: "header" });
assert.deepEqual(r.event, { name: "my_effect_start", params: { my_entry: "header", my_effect_cell: "start_3" } },
  "前の日数が i-6〜i-1 の来訪（今日と7日前を除く）になっていない");
assert.deepEqual(r.state, { v: 1, start: I, before: 3, entry: "header", added: false, after: [], done: false });
let raw = str(r);
assert.deepEqual(openMyEffect(raw, { today: day(3), visitDaysRaw: visits, entry: "direct" }), { state: null, event: null },
  "記録があるのに開くたびに始め直している");
assert.equal(openMyEffect(null, { today: I, visitDaysRaw: "{", entry: "direct" }).state.before, 0, "壊れた来訪日で0にしていない");

// 2・3. 後の日と組
assert.deepEqual(visitMyEffect(raw, I), { state: null, event: null }, "i の日を後に数えている");
r = visitMyEffect(raw, day(2));
assert.deepEqual(r.state.after, [day(2)]);
raw = str(r);
assert.deepEqual(visitMyEffect(raw, day(2)), { state: null, event: null }, "同じ日を2回数えている");
raw = str(addMyEffect(raw, day(6)));
assert.equal(parseMyEffect(raw).added, true, "i+6 に足しても added になっていない");
raw = str(visitMyEffect(raw, day(6)));
assert.deepEqual(addMyEffect(str(openMyEffect(null, { today: I, visitDaysRaw: null, entry: "x" })), day(7)).state, null,
  "i+7 に足して組を変えている");

// 4. 送る日
r = visitMyEffect(raw, day(9));
assert.deepEqual(r.event, { name: "my_effect", params: { my_effect_cell: "added_3_2", my_entry: "header" } }, "i+7〜i+13 の最初の来訪で送っていない");
assert.equal(r.state.done, true);
assert.deepEqual(visitMyEffect(str(r), day(10)), { state: null, event: null }, "my_effect を2回送っている");
const opened = str(openMyEffect(null, { today: I, visitDaysRaw: null, entry: "home_favorites" }));
assert.equal(visitMyEffect(opened, day(13)).event.params.my_effect_cell, "opened_0_0", "i+13 で送っていない・戻らなかった日を数えている");
r = visitMyEffect(opened, day(14));
assert.equal(r.event, null, "i+14 以降に送っている（組の母数が読む日で動く）");
assert.equal(r.state.done, true, "i+14 以降に閉じていない");
assert.equal(addMyEffect(str(r), day(14)).state, null, "閉じた記録を変えている");

// 5. 壊れた記録
for (const bad of ["{", '{"v":2}', '{"v":1,"start":"x"}', "null"]) {
  assert.deepEqual(visitMyEffect(bad, day(9)), { state: null, event: null }, `壊れた記録 ${bad} で送っている`);
  assert.deepEqual(openMyEffect(bad, { today: I, visitDaysRaw: null, entry: "x" }), { state: null, event: null }, `壊れた記録 ${bad} を上書きしている`);
}

// 6. 同意と trackPageView
const at = (n) => new Date(`${day(n)}T03:00:00Z`);
trackMyEffect("open", { entry: "header", now: at(0) });
assert.equal(store.get(MY_EFFECT_KEY), undefined, "Cookie に同意していないのに記録している");
window.gtag = (...args) => sent.push(args);
store.set(VISIT_DAYS_KEY, JSON.stringify([day(-1)]));
trackMyEffect("open", { entry: "header", now: at(0) });
assert.deepEqual(sent.at(-1), ["event", "my_effect_start", { my_entry: "header", my_effect_cell: "start_1" }]);
trackMyEffect("add", { now: at(1) });
assert.equal(parseMyEffect(store.get(MY_EFFECT_KEY)).added, true, "足した時に記録していない");
// 来訪は trackPageView の最初の1回で記録する（時計の今日で。日付の境目をまたいでも通るよう、日数の幅で照らす）
store.set(MY_EFFECT_KEY, str(openMyEffect(null, { today: getDaysAgoJST(2), visitDaysRaw: null, entry: "header" })));
trackPageView("/races");
const after = parseMyEffect(store.get(MY_EFFECT_KEY)).after;
assert.equal(after.length, 1, "最初のページ表示で来訪を記録していない");
store.set(MY_EFFECT_KEY, str(openMyEffect(null, { today: getDaysAgoJST(2), visitDaysRaw: null, entry: "header" })));
trackPageView("/venues");
assert.equal(parseMyEffect(store.get(MY_EFFECT_KEY)).after.length, 0, "2回目のページ表示でも来訪を記録している");
console.log("OK: verify-my-effect");
