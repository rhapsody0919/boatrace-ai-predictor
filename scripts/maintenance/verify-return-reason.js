#!/usr/bin/env node
/**
 * 初回の訪問者への案内「今節の続き」の出す条件・初回の日・組・効きの記録（return_effect_start・return_effect）の境界を照らす。
 *
 * 1. 初回の日: 無ければ今日、既存の印（同意の答え・トップの訪問の印・ほかの boatai-user:）があれば legacy。あれば書かない
 * 2. 出す条件: 新規の端末・今日のレース・☆0件・最終日でない（節の終わりの日の前日まで、最終日の印）・順延が無い（公式の日目が予定の暦と同じ）・閉じていない・受け付けの中
 * 3. 優勝戦までの日数は今日を含めない。曜日は実行環境のタイムゾーンに依らない
 * 4. 組は乱数で半々。壊れた記録は無い物として扱う
 * 5. return_effect は翌日〜6日後の最初の1回だけ。7日後以降は送らずに閉じる。fav は送る時点の☆
 * 6. gtag が無い（Cookie に同意していない）ときは効きの記録を保存も送信もしない。初回の日は同意に依らず書く
 *
 *   node scripts/maintenance/verify-return-reason.js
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

const R = await import("../../src/pure/returnReason.js");
const { recordFirstDay, trackReturnEffect } = await import("../../src/utils/analytics.js");
const { FAVORITES_KEY } = await import("../../src/pure/favorites.js");

assert.equal(R.FIRST_DAY_KEY, "boatai-user:first-day", "初回の日の保存の名前が変わっている（boatai: はキャッシュの全削除で消える）");
assert.equal(R.RETURN_CARD_KEY, "boatai-user:return-card");
assert.equal(R.RETURN_EFFECT_KEY, "boatai-user:return-effect");

const T = "2026-12-03";

// 1. 初回の日
assert.equal(R.firstDayToWrite(null, [], T), T, "印の無い端末は今日");
assert.equal(R.firstDayToWrite(null, ["boatai:predictions-2026-12-03", "i18nextLng"], T), T, "キャッシュ・言語だけなら新規");
assert.equal(R.firstDayToWrite(null, [R.RETURN_CARD_KEY], T), T, "自分の保存は既存の印にしない");
for (const k of ["boatai:cookie-consent", "boatai:visited-before", FAVORITES_KEY, "boatai-user:visit-days"])
  assert.equal(R.firstDayToWrite(null, [k], T), R.LEGACY, `${k} があれば legacy`);
assert.equal(R.firstDayToWrite("2026-12-01", [], T), null, "あれば書かない");
assert.equal(R.firstDayToWrite(R.LEGACY, [], T), null);

// 2. 出す条件
const ok = {
  firstDay: T, today: T, raceDate: T, favoriteCount: 0, seriesStart: "2026-11-30", seriesEnd: "2026-12-05",
  seriesDay: 4, isFinalDay: false, dismissed: false, intakeEnd: null,
};
assert.equal(R.returnCardBlocker(ok), null, "全部を満たせば出す");
assert.equal(R.returnCardBlocker({ ...ok, firstDay: "2026-12-02" }), "not_new", "2日目の端末には出さない");
assert.equal(R.returnCardBlocker({ ...ok, firstDay: R.LEGACY }), "not_new");
assert.equal(R.returnCardBlocker({ ...ok, firstDay: null }), "not_new", "保存が読めなければ出さない");
assert.equal(R.returnCardBlocker({ ...ok, raceDate: "2026-12-02" }), "not_today", "過去のレースでは出さない");
assert.equal(R.returnCardBlocker({ ...ok, favoriteCount: 1 }), "has_favorite");
assert.equal(R.returnCardBlocker({ ...ok, seriesEnd: null }), "no_series", "節の終わりの日が取れなければ出さない");
assert.equal(R.returnCardBlocker({ ...ok, seriesEnd: T }), "final_day", "最終日は出さない");
assert.equal(R.returnCardBlocker({ ...ok, seriesEnd: "2026-12-02" }), "final_day", "順延で終わりの日を過ぎた節も出さない");
assert.equal(R.returnCardBlocker({ ...ok, seriesEnd: "2026-12-04" }), null, "前日は出す");
assert.equal(R.returnCardBlocker({ ...ok, dismissed: true }), "dismissed");
assert.equal(R.returnCardBlocker({ ...ok, isFinalDay: true }), "final_day", "最終日の印があれば出さない");
assert.equal(R.returnCardBlocker({ ...ok, seriesDay: 3 }), "postponed", "順延で日目が暦より遅れたら出さない（日付がずれる）");
assert.equal(R.returnCardBlocker({ ...ok, seriesDay: null }), "no_series_day", "日目が分からなければ出さない");
assert.equal(R.returnCardBlocker({ ...ok, seriesStart: null }), "no_series");
assert.equal(R.returnCardBlocker({ ...ok, intakeEnd: T }), null, "受け付けの最後の日は含む");
assert.equal(R.returnCardBlocker({ ...ok, intakeEnd: "2026-12-02" }), "closed");

// 3. 優勝戦までの日数・曜日
assert.deepEqual(R.finalDayInfo(T, "2026-12-05"), { daysLeft: 2, month: 12, day: 5, weekday: 6 }, "12/5 は土曜・今日を含めず2日");
assert.deepEqual(R.finalDayInfo("2026-12-31", "2027-01-01"), { daysLeft: 1, month: 1, day: 1, weekday: 5 }, "年をまたぐ");

// 4. 組と記録
assert.equal(R.newReturnCard(0).arm, "on");
assert.equal(R.newReturnCard(0.4999).arm, "on");
assert.equal(R.newReturnCard(0.5).arm, "off");
assert.deepEqual(R.newReturnCard(0.9), { v: 1, arm: "off", viewed: false, dismissed: false });
assert.equal(R.parseReturnCard("{"), null);
assert.equal(R.parseReturnCard(JSON.stringify({ v: 1, arm: "x", viewed: false, dismissed: false })), null);
assert.deepEqual(R.parseReturnCard(JSON.stringify(R.newReturnCard(0))), R.newReturnCard(0));

// 5. 効きの記録（純関数）
let r = R.startReturnEffect(null, { today: T, arm: "on" });
assert.deepEqual(r.event, { name: "return_effect_start", params: { rc_cell: "on_meet" } });
const started = JSON.stringify(r.state);
assert.deepEqual(R.startReturnEffect(started, { today: T, arm: "on" }), { state: null, event: null }, "2回目は送らない");
assert.deepEqual(R.startReturnEffect("{", { today: T, arm: "on" }), { state: null, event: null }, "壊れた記録は書き換えない");
const day = (n) => new Date(Date.parse(`${T}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
assert.deepEqual(R.visitReturnEffect(started, { today: T, favoriteCount: 0 }), { state: null, event: null }, "初回の日は送らない");
for (const n of [1, 6]) {
  r = R.visitReturnEffect(started, { today: day(n), favoriteCount: n === 1 ? 1 : 0 });
  assert.deepEqual(r.event, { name: "return_effect", params: { rc_cell: `on_meet_${n === 1 ? "fav" : "nofav"}_${n}` } });
  assert.equal(r.state.done, true);
  assert.deepEqual(R.visitReturnEffect(JSON.stringify(r.state), { today: day(n), favoriteCount: 0 }), { state: null, event: null }, "送った後は送らない");
}
r = R.visitReturnEffect(started, { today: day(7), favoriteCount: 0 });
assert.equal(r.event, null, "7日後は送らない");
assert.equal(r.state.done, true, "7日後に閉じる");

// 6. 保存と送信（analytics）
store.clear();
store.set("boatai:visited-before", "true");
recordFirstDay(new Date(`${T}T03:00:00Z`));
assert.equal(store.get(R.FIRST_DAY_KEY), R.LEGACY, "同意が無くても初回の日は書く");
store.clear();
recordFirstDay(new Date("2026-12-02T15:30:00Z"));
assert.equal(store.get(R.FIRST_DAY_KEY), T, "初回の日は JST（UTC 15:30 は翌日）");

trackReturnEffect("start", { arm: "on", now: new Date(`${T}T03:00:00Z`) });
assert.equal(store.has(R.RETURN_EFFECT_KEY), false, "gtag が無ければ効きの記録を書かない");

const calls = [];
globalThis.window.gtag = (...a) => calls.push(a);
trackReturnEffect("start", { arm: "off", now: new Date(`${T}T03:00:00Z`) });
assert.deepEqual(calls, [
  ["set", "user_properties", { return_arm: "off" }],
  ["event", "return_effect_start", { rc_cell: "off_meet" }],
]);
calls.length = 0;
trackReturnEffect("start", { arm: "off", now: new Date(`${T}T03:00:00Z`) });
assert.equal(calls.length, 0, "start は端末ごとに1回");
store.set(FAVORITES_KEY, JSON.stringify({ racers: [], venues: [12] }));
trackReturnEffect("visit", { now: new Date(`${day(2)}T03:00:00Z`) });
assert.deepEqual(calls, [["event", "return_effect", { rc_cell: "off_meet_fav_2" }]]);

console.log("verify-return-reason: OK");
