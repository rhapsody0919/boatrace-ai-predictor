/**
 * 展示後の画面の「項目名と値」の型（src/pure/exhibitionStory.js）: 同着・欠場・計測なし・進入の崩れ・前のレースなし。
 */
import assert from "node:assert/strict";
import { alertMarks, calcRow, exhibitionStory, liveRecordRows } from "../../src/pure/exhibitionStory.js";
import { rankText, say } from "../../src/pure/exhibitionStoryJa.js";

const TIMES = [6.87, 6.87, 6.64, 6.84, 6.78, 6.72];
const MAWARI = [5.3, 5.1, 5.6, 5.2, 5.4, 5.5];
const boats = (patch = {}) =>
  TIMES.map((time, i) => ({
    name: `選手${i + 1}`, course: i + 1, time, absent: false, mawari: MAWARI[i], lap: MAWARI[i],
    prevRanks: [{ rank: 4, tied: false }, { rank: 2, tied: true }, { rank: 3, tied: false }], stFlag: null, ...patch[i + 1],
  }));
const input = (patch, more = {}) => ({
  raceNo: 5, lapLabel: "半周ラップ", weather: { sector: "tail", speed: 4, wave: 4 }, boats: boats(patch), ...more,
});
const texts = (pairs) => pairs.map((x) => `${say(x.label)} ${say(x.value)}`);
const ids = (s) => s.cards.map((c) => c.id);

const base = exhibitionStory(input());
assert.deepEqual(texts(base.facts), ["展示進入 枠なり"]);
// 風で出る表は下に足す
assert.deepEqual(ids(base), ["fastestTurn", "tailWindSashi"]);
assert.deepEqual(base.cards.map((c) => say(c.title)), ["展示タイム1位の1着率", "追い風時の2コース差し"]);
assert.deepEqual(texts(base.cards[1].today), ["4Rの風 追い風4m・波4cm", "②選手2 展示タイム5位タイ・まわり足1位"]);
assert.equal(texts(exhibitionStory(input({}, { windFrom: "race" })).cards[1].today)[0], "このレースの風 追い風4m・波4cm");
assert.deepEqual(texts(base.cards[0].today), ["③選手3 展示タイム1位・まわり足6位・半周ラップ6位"]);
assert.deepEqual(base.boats[2].prevRanks.map(rankText), ["2位タイ", "3位"], "前々走・前走の2つ");
assert.deepEqual(exhibitionStory(input({ 1: { prevRanks: [{ rank: 4, tied: false }] } })).boats[0].prevRanks.map(rankText), ["－", "4位"], "走が無い所は空ける");
assert.deepEqual([base.boats[0].tied, base.boats[2].tied], [true, false]);

const alone = exhibitionStory(input({ 1: { time: 6.8 }, 2: { time: 6.9, mawari: 5.7 } }));
assert.equal(texts(alone.cards[1].today)[1], "②選手2 展示タイム6位・まわり足6位", "同着でなければタイを付けない");

const absent = exhibitionStory(input({ 3: { absent: true } }));
assert.equal(texts(absent.facts)[0], "欠場 ③");
assert.equal(absent.boats[5].rank, 1, "欠場の値は順位に入れない");

const noTime = exhibitionStory(input({ 2: { time: null } }));
assert.equal(texts(noTime.facts)[0], "展示タイム記録なし ②");
assert.deepEqual(ids(noTime), ["fastestTurn"], "2コースの値が無ければ追い風の表は出さない");

const none = Object.fromEntries([1, 2, 3, 4, 5, 6].map((b) => [b, { time: null, mawari: null, lap: null }]));
const empty = exhibitionStory(input(none));
assert.equal(texts(empty.facts)[0], "展示タイム 計測なし");
assert.deepEqual([empty.cards, empty.measured], [[], false]);

const moved = exhibitionStory(input({ 5: { course: 6 }, 6: { course: 5 } }));
assert.deepEqual(texts(moved.facts), ["展示進入 1-2-3-4-6-5"]);

assert.deepEqual(ids(exhibitionStory(input({}, { raceNo: 1, weather: null }))), ["fastestTurn"], "前のレースが無い");
assert.deepEqual(ids(exhibitionStory(input({}, { weather: { sector: "head", speed: 6, wave: 4 } }))), ["fastestTurn"]);
assert.deepEqual(texts(exhibitionStory(input({ 3: { stFlag: "F" }, 5: { stFlag: "F" }, 6: { stFlag: "L" } })).facts), [
  "展示進入 枠なり",
  "スタート展示F ③⑤",
  "スタート展示L ⑥",
]);
assert.deepEqual(base.cards[1].rates.map((r) => `${say(r.label)} ${say(r.value)} ${say(r.count)} ${r.today ? say(r.today) : "-"}`), [
  "追い風4m以上 11.1% 50,442レース 追い風4m",
  "追い風2〜3m 10.5% 67,942レース -",
  "風速1m以下・横風 8.4% 181,494レース -",
]);
assert.deepEqual(base.cards[0].rates.map((r) => `${say(r.value)} ${say(r.count)} ${r.today ? say(r.today) : "-"}`), ["14.0% 287,268走 ③選手3", "7.8% 1,416,722走 -"]);
assert.deepEqual(
  [["waiting", false], ["none", false], ["waiting", true], ["after", false], ["error", false]].map(([s, a]) => {
    const row = calcRow(s, a);
    return row && texts([row])[0];
  }),
  ["展示後の予想 計算前", "展示後の予想 計算なし", "展示後の予想 計算なし（欠場）", null, null],
);
const mine = liveRecordRows({ 5: { n: 10, hit: 5 } }, { 5: { n: 4, hit: 1 } }, 5);
assert.deepEqual(texts(mine), ["過去の展示後アラートの3着以内 50%", "全部の5号艇の3着以内 25%"]);
assert.equal(say(mine[0].count), "10件中5件");
assert.equal(rankText(null), "－");
assert.deepEqual(
  [[true, true], [true, false], [false, true], [false, false], [true, null]].map(([m, l]) => {
    const marks = alertMarks(m, l);
    return marks && texts(marks).join("／");
  }),
  ["朝 あり／展示後 あり", "朝 あり／展示後 なし", "朝 なし／展示後 あり", null, "朝 あり"],
);
assert.throws(() => exhibitionStory({ boats: [] }), /6艇/);

console.log("verify-exhibition-story: OK");
