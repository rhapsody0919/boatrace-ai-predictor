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
import { fmtFactValue } from "../../src/utils/analogyFormat.js";
import { fmtFactPair } from "../../src/pure/predictionAssistDeepDive.js";
import { ASSIST_COPY as C } from "../../src/data/thinkingAssistCopy.js";
import { thinkingAssistFacts } from "../../e2e/thinking-assist-fixture.js";

const fx = { facts: thinkingAssistFacts() };
const base = fx.facts.today;
const recentOf = (today, boat = 1) =>
  featChips({ boat, today, finalRound: true }).find(
    (f) => f.id === "recentWin",
  );

// 1号艇の直近30走の1着率は6艇中2位（固定データ）。札は付かない
assert.equal(
  recentOf(base),
  undefined,
  "前提: 固定データの1号艇は一番ではない",
);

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
assert.equal(
  C.feat.recentWin(recentOf(absent).rank),
  "直近30走の1着率 5艇中1位",
);
assert.equal(
  C.factMark("平均ST（直近30走）", { of: 5, from: 5, to: 5 }),
  "平均ST 記録のある5艇中5位",
);
assert.equal(
  C.factMark("平均ST（直近30走）", { of: 5, from: 1, to: 1, racing: 5 }),
  "平均ST 5艇中1位",
);

// 出走表の札（図の「良い方の札」）: 一番良い（bucket 1）で差が大きい材料。名前の「（直近30走）」は札では省く
const scope = factsScope(fx.facts.facts, base, 1, null);
const mark = boardFactMark(
  factChips({ scope, today: base, boat: 1, post: false, finalRound: true }),
);
assert.equal(
  mark.key,
  "st_mean30",
  "前提: NC の1号艇は平均ST が一番で差が大きい",
);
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

// ---- 文言の完全一致（この PR で変えた factMark・feat.recentWin と、並びの feat・featWhy・項目名を1字単位で固定する）----
const r6 = (from, to = from) => ({ of: 6, from, to });
assert.equal(C.factMark("直近30走の1着率", r6(1)), "直近30走の1着率 6艇中1位");
assert.equal(
  C.factMark("直近30走の1着率", r6(1, 2)),
  "直近30走の1着率 6艇中1〜2位",
);
assert.equal(C.factMark("全国勝率", r6(1)), "全国勝率 6艇中1位");
assert.equal(
  C.factMark("当地勝率", { of: 5, from: 1, to: 1 }),
  "当地勝率 記録のある5艇中1位",
);
assert.equal(
  C.factMark("当地勝率", { of: 5, from: 1, to: 1, racing: 5 }),
  "当地勝率 5艇中1位",
);
assert.equal(
  C.factMark("当地勝率", { of: 5, from: 1, to: 1, racing: 6 }),
  "当地勝率 記録のある5艇中1位",
);
assert.equal(
  C.factMark("モーター2連率", { of: 6, from: 1, to: 1, racing: 6 }),
  "モーター2連率 6艇中1位",
);
assert.equal(
  C.factMark("平均ST（直近30走）", r6(1)),
  "平均ST 6艇中1位",
  "名前の「（直近30走）」は札では省く",
);
assert.equal(
  C.feat.recentWin({ of: 4, from: 2, to: 3, racing: 4 }),
  "直近30走の1着率 4艇中2〜3位",
);
// 札5種（オーナー 12/8「5件とも推奨どおり」）: 判定の言葉をやめ「項目名 6艇中N位」。押すと値と次の艇の値。決まり手は順位でなく内訳
assert.deepEqual(
  [
    C.feat.stFast(r6(1)),
    C.feat.seriesGood(r6(1)),
    C.feat.natTop(r6(1)),
    C.feat.locTop({ of: 5, from: 1, to: 1, racing: 6 }),
    C.feat.locNone,
    C.feat.tech("まくり", 8, 3),
  ],
  [
    "平均ST 6艇中1位",
    "今節の平均着順点 6艇中1位",
    "全国勝率 6艇中1位",
    "当地勝率 記録のある5艇中1位",
    "当地の記録なし",
    "勝ち決まり手 まくり（1着8回中3回）",
  ],
);
assert.deepEqual(
  [
    C.featWhy.stFast("0.13", "0.14"),
    C.featWhy.seriesGood("9.50", "8.57"),
    C.featWhy.recentWin("42%", "30%"),
    C.featWhy.natTop("7.29", "6.16"),
    C.featWhy.locTop("7.57", "6.93"),
    C.featWhy.locNone,
    C.featWhy.tech(5, "まくり", 3),
  ],
  [
    "平均ST（直近30走） 0.13（次に早い艇 0.14）",
    "今節の平均着順点（前日まで） 9.50点（次の艇 8.57点）",
    "直近30走の1着率 42%（次の艇 30%）",
    "全国勝率 7.29（次の艇 6.16）",
    "当地勝率 7.57（次の艇 6.93）",
    "当地勝率の記録が無い",
    "直近90日の1着5回のうちまくりが3回（6艇の比べではない）",
  ],
);
// 札の順位と次の艇の値（固定データ）: 平均ST は1号艇が一番早く次は5号艇 0.1383。全国勝率・当地勝率は3号艇が一番で、当地は6号艇の 0.00 を外した5艇
const chipOf = (boat, id) =>
  featChips({ boat, today: base, finalRound: true }).find((f) => f.id === id);
const st = chipOf(1, "stFast");
assert.deepEqual(
  [st.key, st.rank.of, st.rank.from, st.rank.to, st.rank.value, st.rank.next],
  ["st_mean30", 6, 1, 1, 0.132, 0.1383],
);
const nat = chipOf(3, "natTop");
assert.deepEqual([nat.rank.of, nat.rank.value, nat.rank.next], [6, 7.29, 6.16]);
const loc = chipOf(3, "locTop");
assert.deepEqual([loc.rank.of, loc.rank.value, loc.rank.next], [5, 7.57, 6.93]);
assert.equal(C.feat.locTop(loc.rank), "当地勝率 記録のある5艇中1位");
// 同じ値で一番を分け合うとき: 札は「1〜2位」、次の艇は同じ値の艇でなく、その下の一番（ファン評価 P2）
const stTie = structuredClone(base);
stTie.items.st_mean30.values[4] = 0.132;
const tieChip = featChips({ boat: 1, today: stTie, finalRound: true }).find(
  (f) => f.id === "stFast",
);
assert.equal(C.feat.stFast(tieChip.rank), "平均ST 6艇中1〜2位");
assert.equal(tieChip.rank.next, 0.1469);
// 今日の値の表記で同じに見えるときだけ1桁足す（順位は丸める前の値で付ける。ファン評価 P2）
assert.deepEqual(fmtFactPair(fmtFactValue, "st_mean30", 0.132, 0.1383), [
  "0.13",
  "0.14",
]);
assert.deepEqual(fmtFactPair(fmtFactValue, "st_mean30", 0.132, 0.134), [
  "0.132",
  "0.134",
]);
assert.deepEqual(fmtFactPair(fmtFactValue, "recent_win30", 0.421, 0.418), [
  "42.1%",
  "41.8%",
]);
assert.deepEqual(fmtFactPair(fmtFactValue, "nat_win", 7.29, null), [
  "7.29",
  "—",
]);
assert.equal(C.featTitle, "成績から付けた札");
assert.deepEqual(Object.values(C.factNames), [
  "全国勝率",
  "当地勝率",
  "直近30走の1着率",
  "モーター2連率",
  "ボート2連率",
  "平均ST（直近30走）",
  "展示タイム",
  "今節の平均着順点",
]);
assert.deepEqual(Object.entries(C.factWords), [
  ["high", "高い"],
  ["low", "低い"],
  ["early", "早い"],
  ["late", "遅い"],
  ["fast", "速い"],
  ["slow", "遅い"],
]);
// 旧の言い方は出さない
assert.ok(
  ![C.feat.recentWin(r6(1)), C.factMark("平均ST（直近30走）", r6(1))].some(
    (t) => /が一番|最近よく勝つ/.test(t),
  ),
);

console.log("全ての検証に成功しました");
