#!/usr/bin/env node
/**
 * 生の HTML の本文のモデル（src/pure/rawBody.js）が、画面と同じ文字・同じ訳から作られ、選手名等を出さず、トップは全件を置かず、4件目から hidden で、断り（結果を保証しない・20歳以上）を欠かさないことを守る。
 * DB・ネットワークは使わない（純粋関数を直に呼ぶ）。画面の訳は ja の common.json から読む。
 */
import assert from "node:assert/strict";
import ja from "../../src/locales/ja/common.json" with { type: "json" };
import { buildRawBodyModel, RAW_BODY_KINDS } from "../../src/pure/rawBody.js";
import { ADULT_NOTE, listPicks, PICKS_HEADING, PICKS_LEAD, PICKS_MORE_LINK, PICKS_TOP_OPEN, pickLineTail } from "../../src/pure/todayAiPicks.js";

const venueName = (code) => ja.venues[code];
const disclaimer = ja.home.disclaimer;
const race = (venue_code, race_number, start_time) => ({ venue_code, race_number, start_time, cancelled: false });
const WIN = [0.3, 0.25, 0.15, 0.12, 0.1, 0.08];
const day = {
  predictions: [1, 2, 3, 4, 5].map((n) => ({ race_id: `r${n}`, p_win: WIN })).concat([{ race_id: "r6", p_win: [0.2, 0.2, 0.2, 0.2, 0.1, 0.1] }]),
  races: new Map([
    ["r1", race(2, 1, "10:10:00")], ["r2", race(5, 1, "10:20:00")], ["r3", race(2, 2, "10:30:00")],
    ["r4", race(2, 3, "10:40:00")], ["r5", race(5, 2, "10:50:00")], ["r6", race(5, 3, "11:00:00")],
  ]),
  absentRaceIds: new Set(),
};
const picks = listPicks(day);
const base = { date: "2026-12-21", h1: "H1 の文", picks, venueName, disclaimer };
const model = (kind, extra = {}) => buildRawBodyModel({ ...base, kind, ...extra });

// 画面と同じ文字（定数と訳）から出る。二重に持たない
const today = model("today");
assert.equal(today.h1, "H1 の文");
assert.equal(today.sections.length, 1);
assert.equal(today.sections[0].heading, PICKS_HEADING);
assert.equal(today.sections[0].lead, PICKS_LEAD);
assert.deepEqual(today.links, [{ href: "/ai-prediction", text: PICKS_MORE_LINK }], "/today は自分へのリンクを持たない");
assert.equal(today.disclaimer, `${ja.home.disclaimer}。${ADULT_NOTE}`);
assert.match(today.disclaimer, /結果を保証するものではありません/);
assert.match(today.disclaimer, /日本国内に住む20歳以上/);
assert.equal(PICKS_HEADING, "今日の AI予想", "画面の見出しの文字（承認モック版14）");

// /today は全レース。4件目から hidden。リンクは画面と同じ形
const items = today.sections[0].items;
assert.equal(items.length, picks.length, "全レース");
assert.deepEqual(items.map((x) => x.hidden), [false, false, false, true, true, true]);
assert.equal(PICKS_TOP_OPEN, 3);
assert.equal(items[0].href, "/race/r1?tab=aiPrediction");
// 本文の1行は、画面の畳んだ行と同じ関数（pickLineTail）と同じ会場の訳から作る（片方だけ直して食い違わない）
picks.forEach((p, i) => assert.equal(items[i].text, `${p.start_time} ${ja.venues[p.venue_code]} ${pickLineTail(p)}`, `${i}行目: 画面と同じ文字`));
assert.equal(items[0].text, `10:10 ${ja.venues[2]} 1R 1着の見込みが最も高いのは1号艇（30%）`, "時刻・会場・R・いちばん高い艇と%だけ（何の%かを行に含む）");
assert.equal(items[5].text, `11:00 ${ja.venues[5]} 3R 1着の見込みはほぼ横並び（1〜4号艇が20.0%）`, "表示の%が同じ艇が複数なら言い切らない（画面の1文と同じ pickLineTail）");

// 出さない物: 選手名・オッズ・払戻・着順・禁止語
const everything = JSON.stringify([today, model("top"), model("venue", { venueCode: 2 })]);
assert.doesNotMatch(everything, /選手|オッズ|払戻|着順|的中|回収|競艇/);
// 見込みの0件（朝の前）は節を出さず、偽の「予想なし」の文も作らない
assert.deepEqual(model("today", { picksReady: false }).sections, []);
assert.deepEqual(model("today", { picks: [] }).sections, []);

// トップは全件を置かず、会場ごとの件数と /venue/N・/today
const top = model("top");
assert.deepEqual(top.sections[0].items, [
  { href: "/venue/2", text: `${ja.venues[2]} 3レース`, hidden: false },
  { href: "/venue/5", text: `${ja.venues[5]} 3レース`, hidden: false },
]);
assert.match(top.sections[0].lead, /件数/, "トップの「n レース」が番号でなく件数だと導きで言う");
assert.ok(!JSON.stringify(top).includes("/race/"), "トップに /race へのリンクを置かない");
assert.deepEqual(top.links.map((l) => l.href), ["/ai-prediction", "/today"]);

// 会場はその会場の各レースだけ
const venue = model("venue", { venueCode: 5 });
assert.deepEqual(venue.sections[0].items.map((x) => x.href), ["/race/r2?tab=aiPrediction", "/race/r5?tab=aiPrediction", "/race/r6?tab=aiPrediction"]);
assert.deepEqual(venue.sections[0].items.map((x) => x.hidden), [false, false, false]);

// 入力の誤りは黙って通さない
assert.deepEqual([...RAW_BODY_KINDS], ["top", "today", "venue"]);
assert.throws(() => model("race"), /未知の kind/);
assert.throws(() => model("venue"), /venueCode/);
console.log("verify-raw-html-body: OK");
