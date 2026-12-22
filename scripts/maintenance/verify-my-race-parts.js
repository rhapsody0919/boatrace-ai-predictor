#!/usr/bin/env node
/**
 * /my のレースボード（myRaceParts.js）が、既定の4部品・知らない card の扱い・存在しない日の ?race= を外すこと・my_parts_count の区分を守ることを照らす。
 *
 * 既定がオーナーの決め（直前情報 → 期別の勝率 → 今節の得点率と準優の目安 → モーター2連率）とずれる・2026-02-31 のレースを開く・
 * 今日とレースのタブで数の区分がずれると、レースボードが別のレースを描くか計測が比べられなくなる（race-board.md §1・§2・§5、spec §6）。
 *
 *   node scripts/maintenance/verify-my-race-parts.js
 */
import assert from "node:assert/strict";
import { addItem, normalizeLayout, parseLayout, serializeLayout } from "../../src/pure/indicatorLayout.js";
import {
  MY_RACE_CARDS, MY_RACE_CATALOG, MY_RACE_DEFAULT_ITEMS, MY_RACE_SCENE, myPartsCount, readRaceParam,
} from "../../src/pure/myRaceParts.js";

const today = "2026-12-08";

// 既定の4つ（オーナー 2026-12-01）と、24部品の表（AI予想の3部品を足す。種類ごとに別の部品、既定に入れない）（オッズを足す。レーン C）（買い目の3部品を1つずつ足す。オーナー 2026-12-13「全て良い」。出走表を足す。オーナー 2026-12-15・12-17）
assert.deepEqual(MY_RACE_DEFAULT_ITEMS.map((it) => it.card),
  ["myRace.before", "myRace.period.winRate", "myRace.meet.score", "myRace.motor.top2Rate"]);
assert.equal(MY_RACE_CARDS.length, 33);
assert.equal(new Set(MY_RACE_CARDS).size, 33, "id は重ならない");
// 保存済みの配置が id で部品を探すので、id の綴りと並び（足す板の順）を固定する（id の変更は保存を壊す）
assert.deepEqual(MY_RACE_CARDS, [
  "myRace.before",
  "myRace.before.start",
  "myRace.before.water",
  "myRace.recent10",
  "myRace.period.winRate",
  "myRace.period.top2Rate",
  "myRace.period.top3Rate",
  "myRace.period.avgSt",
  "myRace.meet.st",
  "myRace.meet.score",
  "myRace.meet.rank",
  "myRace.motor.top2Rate",
  "myRace.motor.top3Rate",
  "myRace.bet.similarTop",
  "myRace.bet.manshu",
  "myRace.bet.ticket",
  "myRace.course.firstRate",
  "myRace.course.top2Rate",
  "myRace.course.top3Rate",
  "myRace.course.avgSt",
  "myRace.entryTable",
  "myRace.course.stats",
  "myRace.period.trend",
  "myRace.motor.trend",
  "myRace.odds",
  "myRace.nige.loss",
  "myRace.nige.sim",
  "myRace.entry.course",
  "myRace.venue.tendency",
  "myRace.pit.report",
  "myRace.ai.finish",
  "myRace.ai.firstSecond",
  "myRace.ai.alert",
]);
assert.ok(MY_RACE_CARDS.includes("myRace.bet.similarTop"), "類似レースでよく出た3連単（race-board.md §3）");
assert.ok(MY_RACE_CARDS.includes("myRace.bet.manshu"), "万舟の割合（race-board.md §3）");
assert.ok(MY_RACE_CARDS.includes("myRace.bet.ticket"), "買い目（race-board.md §3）");
for (const it of MY_RACE_DEFAULT_ITEMS) assert.ok(MY_RACE_CARDS.includes(it.card));
assert.ok(MY_RACE_CARDS.every((c) => c.startsWith("myRace.")), "今日のボードの race.pins・部品化の race.* とぶつけない");

// 保存が無い人は既定を描く。保存は scene myRace（今日のボードの my と分ける）
const empty = normalizeLayout(parseLayout(null, MY_RACE_SCENE), MY_RACE_CATALOG, today);
assert.equal(empty.status, "default");
assert.deepEqual(empty.items.map((it) => it.card), MY_RACE_DEFAULT_ITEMS.map((it) => it.card));
// 足すのは params の無い部品だけ。同じ部品は1つまで
const added = addItem(null, { card: "myRace.recent10" }, MY_RACE_CATALOG, today);
assert.equal(added.result, "added");
assert.equal(addItem(added.items, { card: "myRace.recent10" }, MY_RACE_CATALOG, today).result, "exists");
assert.equal(addItem(null, { card: "myRace.before", params: { raceId: "x" } }, MY_RACE_CATALOG, today).result, "invalid");
assert.equal(addItem(null, { card: "race.pins" }, MY_RACE_CATALOG, today).result, "invalid", "今日のボードの部品は足さない");
const saved = normalizeLayout(parseLayout(serializeLayout(MY_RACE_SCENE, added.items), MY_RACE_SCENE), MY_RACE_CATALOG, today);
assert.equal(saved.status, "saved");
assert.equal(saved.items.at(-1).card, "myRace.recent10");

// ?race= の検め: 形・場・R・暦の上の日
assert.equal(readRaceParam("2026-12-08-12-07"), "2026-12-08-12-07");
assert.equal(readRaceParam("2024-02-29-01-01"), "2024-02-29-01-01", "閏年の2/29は通す");
assert.equal(readRaceParam("2026-02-29-01-01"), null, "閏年でない2/29は外す");
assert.equal(readRaceParam("2026-02-31-12-07"), null, "存在しない日は外す");
assert.equal(readRaceParam("2026-13-01-12-07"), null);
assert.equal(readRaceParam("2026-12-08-25-07"), null, "場は24まで");
assert.equal(readRaceParam("2026-12-08-12-13"), null, "R は12まで");
assert.equal(readRaceParam(null), null);
assert.equal(readRaceParam(""), null);

// my_parts_count の区分（spec §6）
assert.equal(myPartsCount("default", 4), "default");
assert.equal(myPartsCount("newer", 3), "default", "編集できない保存は default");
assert.equal(myPartsCount("broken", 3), "default");
assert.equal(myPartsCount("empty", 0), "0");
assert.equal(myPartsCount("saved", 2), "1-2");
assert.equal(myPartsCount("saved", 3), "3-5");
assert.equal(myPartsCount("saved", 5), "3-5");
assert.equal(myPartsCount("saved", 6), "6+");

console.log("OK: verify-my-race-parts");
