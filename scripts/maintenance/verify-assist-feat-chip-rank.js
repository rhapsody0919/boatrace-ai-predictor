/**
 * verify-assist-feat-chip-rank.js - 思考アシストの成績の札（「最近よく勝つ」）と出走表の札（図の「良い方の札」）が、
 * 今日の6艇の順位（「直近30走の1着率 6艇中1位」）で出ることを見る（G1 束11。assistSummary の featChips・factChips・boardFactMark と
 * ASSIST_COPY の feat.recentWin・factMark）。固定データは 2026-10-06 徳山10R の本番 v16 応答（e2e/thinking-assist-fixture.json.gz）。
 *
 * 実行: node scripts/maintenance/verify-assist-feat-chip-rank.js
 */
import assert from "node:assert/strict";
import {
  boardFactMark,
  factChips,
  factsScope,
  featChips,
} from "../../src/utils/assistSummary.js";
import { ASSIST_COPY as C } from "../../src/data/thinkingAssistCopy.js";
import { thinkingAssistFacts } from "../../e2e/thinking-assist-fixture.js";

const fx = { facts: thinkingAssistFacts() };
const base = fx.facts.today;
const recentOf = (today, boat = 1) =>
  featChips({ boat, today, finalRound: true }).find((f) => f.id === "recentWin");

// 1号艇の直近30走の1着率は6艇中2位（固定データ）。札は付かない
assert.equal(recentOf(base), undefined, "前提: 固定データの1号艇は一番ではない");

// 1号艇を一番にする: 札は「直近30走の1着率 6艇中1位」。旧の「最近よく勝つ」は出さない
const top = structuredClone(base);
top.items.recent_win30.values[0] = 0.99;
const chip = recentOf(top);
assert.deepEqual([chip.rank.of, chip.rank.from, chip.rank.to], [6, 1, 1]);
assert.equal(C.feat.recentWin(chip.rank), "直近30走の1着率 6艇中1位");
assert.ok(!C.feat.recentWin(chip.rank).includes("最近よく勝つ"));

// 同じ値の艇がいれば幅（同値を含む「一番」の札なので 1〜2位）
const tie = structuredClone(top);
tie.items.recent_win30.values[1] = 0.99;
assert.equal(
  C.feat.recentWin(recentOf(tie).rank),
  "直近30走の1着率 6艇中1〜2位",
);

// 値のある艇が5艇: 6艇立てで6号艇の値だけ無い日は「記録のある5艇中」、6号艇が欠場（classes が null）で出走が5艇の日は「5艇中」
const five = structuredClone(top);
five.items.recent_win30.values[5] = null;
assert.equal(
  C.feat.recentWin(recentOf(five).rank),
  "直近30走の1着率 記録のある5艇中1位",
);
const absent = structuredClone(five);
absent.classes[5] = null;
assert.equal(C.feat.recentWin(recentOf(absent).rank), "直近30走の1着率 5艇中1位");
assert.equal(C.factMark("平均ST（直近30走）", { of: 5, from: 5, to: 5 }), "平均ST 記録のある5艇中5位");
assert.equal(C.factMark("平均ST（直近30走）", { of: 5, from: 1, to: 1, racing: 5 }), "平均ST 5艇中1位");

// 出走表の札（図の「良い方の札」）: 一番良い（bucket 1）で差が大きい材料。名前の「（直近30走）」は札では省く
const scope = factsScope(fx.facts.facts, base, 1, null);
const mark = boardFactMark(
  factChips({ scope, today: base, boat: 1, post: false, finalRound: true }),
);
assert.equal(mark.key, "st_mean30", "前提: NC の1号艇は平均ST が一番で差が大きい");
assert.equal(C.factMark(C.factNames[mark.key], mark.rank), "平均ST 6艇中1位");
const markRecent = boardFactMark(
  factChips({ scope, today: top, boat: 1, post: false, finalRound: true }),
);
assert.equal(markRecent.key, "recent_win30");
assert.equal(
  C.factMark(C.factNames[markRecent.key], markRecent.rank),
  "直近30走の1着率 6艇中1位",
);
assert.ok(
  !/が一番/.test(C.factMark("直近30走の1着率", markRecent.rank)),
  "旧の「が一番高い」の言い方は出さない",
);

console.log("全ての検証に成功しました");
