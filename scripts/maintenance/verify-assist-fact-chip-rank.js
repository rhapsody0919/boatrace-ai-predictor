/**
 * verify-assist-fact-chip-rank.js - 思考アシストの「差がつく材料」の札が、今日の6艇の順位（6艇中◯位）・全体との差・金の線の出し分けを
 * 正しく持つことを見る（G1 束10a。assistSummary.factChips・factDiffPoints と ASSIST_COPY の札の文）。
 * 固定データは 2026-10-06 徳山10R（準優勝戦・1号艇B1）の本番 v16 応答（e2e/thinking-assist-fixture.json.gz）。
 *
 * 実行: node scripts/maintenance/verify-assist-fact-chip-rank.js
 */
import assert from "node:assert/strict";
import {
  factChips,
  factDiffPoints,
  factsScope,
} from "../../src/utils/assistSummary.js";
import { ASSIST_COPY as C } from "../../src/data/thinkingAssistCopy.js";
import { judgeGap, judgeLabelKey } from "../../src/utils/analogyFacts.js";
import { thinkingAssistFacts } from "../../e2e/thinking-assist-fixture.js";

const fx = { facts: thinkingAssistFacts() };
const today = fx.facts.today;
// NC（全国）はぶれ幅が重ならない材料が多く、NCR（準優勝戦・件数が少ない）は全部重なる
const scope = factsScope(fx.facts.facts, today, 1, null);
const scopeNcr = factsScope(fx.facts.facts, today, 1, "junyu");
const chipsOf = (t, finalRound = true, sc = scope) =>
  factChips({ scope: sc, today: t, boat: 1, post: false, finalRound });
const by = (chips, key) => chips.find((c) => c.key === key);

const chips = chipsOf(today);
const st = by(chips, "st_mean30");
const motor = by(chips, "motor_2");

// 順位: 平均ST は1号艇が6艇で一番早い（1位）、モーター2連率は最下位（6位）
assert.deepEqual(
  [st.rank.of, st.rank.from, st.rank.to],
  [6, 1, 1],
  "平均ST は6艇中1位",
);
assert.deepEqual([motor.rank.of, motor.rank.to], [6, 6], "モーターは6艇中6位");
assert.equal(C.factRank(st.rank, null), "6艇中1位", "一番上は語を添えない");
assert.equal(
  C.factRank(motor.rank, C.factWords[motor.bad]),
  "6艇中6位（一番低い）",
  "一番下は良い悪いの語を添える",
);

// 準優勝戦の日の今節の平均着順点は今日に使わない（順位も出さない）
const series = by(chips, "series_score");
assert.equal(series.off, true);
assert.equal(series.rank, null, "off の材料は順位を出さない");

// 金: ぶれ幅が重ならない材料の hit だけ。unclear（モーター2連率）は灰
assert.equal(st.gold, true, "ぶれ幅が重ならない hit は金");
assert.equal(motor.gold, true, "差が小さめ（some）でも重ならなければ金");
assert.equal(by(chips, "nat_win").gold, false, "hit でない材料は金にしない");
const ncr = chipsOf(today, true, scopeNcr);
assert.equal(by(ncr, "st_mean30").level, "unclear", "前提: NCR はぶれ幅が重なる");
assert.ok(by(ncr, "st_mean30").hit, "前提: hit のまま");
assert.ok(
  ncr.every((c) => c.gold === false),
  "unclear・none は hit でも金にしない（灰）",
);

// 記録の無い艇がいる: 当地勝率は5艇（6号艇が記録なし）で、1号艇は5艇中の最下位
const loc = by(chips, "loc_win");
assert.deepEqual([loc.rank.of, loc.rank.to], [5, 5]);
assert.equal(
  C.factRank(loc.rank, C.factWords[loc.bad]),
  "記録のある5艇中5位（一番低い）",
);

// 値のある艇が5艇: 6艇立てで6号艇の平均ST だけ無い日は「記録のある5艇中」、
// 6号艇が欠場（classes が null）で出走が5艇の日は「5艇中」
const five = structuredClone(today);
five.items.st_mean30.values[5] = null;
const st5 = by(chipsOf(five), "st_mean30");
assert.deepEqual([st5.rank.of, st5.rank.racing], [5, 6]);
assert.equal(C.factRank(st5.rank, null), "記録のある5艇中1位");
const absent = structuredClone(five);
absent.classes[5] = null;
const stAbsent = by(chipsOf(absent), "st_mean30");
assert.deepEqual([stAbsent.rank.of, stAbsent.rank.racing], [5, 5]);
assert.equal(C.factRank(stAbsent.rank, null), "5艇中1位");
assert.equal(C.factRank(st.rank, null), "6艇中1位", "6艇そろえば「記録のある」を付けない");

// 同じ値の艇は幅（from〜to）
const tie = structuredClone(today);
const v = tie.items.st_mean30.values;
v[1] = v[0];
const stTie = by(chipsOf(tie), "st_mean30");
assert.deepEqual([stTie.rank.from, stTie.rank.to], [1, 2]);
assert.equal(C.factRank(stTie.rank, null), "6艇中1〜2位");

// 差: 率（丸めない）− 全体の率。丸めた率から引き直さない（205/380 は 54% と表示するが、54 − 42.3 の +11.7 でなく +11.6）
assert.equal(C.factDiff(factDiffPoints(205 / 380, "42.3")), "差 +11.6ポイント");
assert.equal(C.factDiff(factDiffPoints(0.37, "42.3")), "差 −5.3ポイント");
assert.equal(C.factDiff(factDiffPoints(0.423, "42.3")), "差 0.0ポイント");
assert.equal(
  C.factValue("57.7", 26, "54.6"),
  "このときの1着 26件中 57.7%（全体 54.6%）",
  "条件（このときの着順）を頭に置き、率は小数1桁。選手本人の成績に読まれない",
);
assert.equal(
  C.factValue("76.9", 22, "69.7", 2),
  "このときの2着以内 22件中 76.9%（全体 69.7%）",
);

// ---- 値そのもの（製品の factChips・文言の関数を呼んで、順位・率・差・金にする条件・語を固定する）----
const pick = (cs) =>
  cs.map((c) =>
    [
      c.key,
      c.level,
      c.bucket,
      c.hit,
      c.gold,
      c.pair?.join("/") ?? "-",
      c.rank ? `${c.rank.from}-${c.rank.to}/${c.rank.of}` : "-",
    ].join(" "),
  );
assert.deepEqual(
  pick(chips),
  [
    "nat_win large 3 false false - 3-3/6",
    "recent_win30 large 2 false false - 2-2/6",
    "series_score large 1 false false - -",
    "loc_win large 6 true true 325/1187 5-5/5",
    "st_mean30 large 1 true true 123/277 1-1/6",
    "motor_2 some 6 true true 205/675 6-6/6",
    "boat_2 unclear 2 false false - 2-2/6",
  ],
  "NC（全国）の1号艇の札: 項目・判定・位置・当たり/母数・順位",
);
assert.deepEqual(
  pick(ncr),
  [
    "nat_win unclear 3 false false - 3-3/6",
    "loc_win unclear 6 true false 14/34 5-5/5",
    "recent_win30 unclear 2 false false - 2-2/6",
    "st_mean30 unclear 1 true false 13/22 1-1/6",
    "boat_2 unclear 2 false false - 2-2/6",
    "motor_2 unclear 6 true false 15/26 6-6/6",
    "series_score none 1 false false - -",
  ],
  "NCR（準優勝戦）の1号艇の札",
);
assert.deepEqual(
  [scope.kind, scope.n, scopeNcr.kind, scopeNcr.n],
  ["NC", 3339, "NCR", 119],
);
assert.deepEqual(
  [st, motor, by(chips, "loc_win")].map((c) => [c.good, c.bad]),
  [
    ["early", "late"],
    ["high", "low"],
    ["high", "low"],
  ],
);
// 差（公開している値どうしの差）
assert.equal(C.factDiff(factDiffPoints(13 / 22, "54.6")), "差 +4.5ポイント");
assert.equal(C.factDiff(factDiffPoints(14 / 34, "54.6")), "差 −13.4ポイント");
assert.equal(C.factDiff(factDiffPoints(0.5465, "54.6")), "差 0.0ポイント");

// 文言の部品（語・名前・着順の言葉・旧の札の文。旧の札の文は全貌動画が使う）
assert.deepEqual(Object.entries(C.factWords), [
  ["high", "高い"],
  ["low", "低い"],
  ["early", "早い"],
  ["late", "遅い"],
  ["fast", "速い"],
  ["slow", "遅い"],
]);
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
assert.deepEqual(Object.values(C.factLevel), [
  "差が大きい",
  "差がある",
  "差は小さい",
  "件数が少なく差ははっきりしない",
]);
for (const [t, label] of [
  [1, "1着"],
  [2, "2着以内"],
  [3, "3着以内"],
]) {
  assert.equal(
    C.factHit("高い", 77, 1793, 72, t),
    `▲6艇で一番高いとき ${label} 77%・1,793件（全体 72%）`,
  );
  assert.equal(
    C.factValue("77.0", 1793, "72.0", t),
    `このときの${label} 1,793件中 77.0%（全体 72.0%）`,
  );
}
assert.equal(C.factNoToday, "今日の値なし");
assert.equal(C.factFinalOff("準優勝戦"), "準優勝戦の日は使わない");
assert.equal(C.factsHeading(3), "差がつく材料（3号艇）");
assert.equal(C.factsNotCause, "過去の割合で、原因とは限らない");
assert.equal(C.factsAll(2), "全部の材料（2号艇）");

// 灰の札の理由: judgeLabelKey の3通り（unclearTiny＝差5ポイント未満・unclearFew＝少ない側が100件未満・unclear＝件数は足りるがぶれ幅が重なる）で
// 文を言い分ける。件数が多い NC で「件数が少なく」と出さない（#4054 のファン評価 P2）
assert.deepEqual(
  Object.entries(C.factReason),
  [
    ["unclearFew", "件数が少なく差ははっきりしない"],
    ["unclearTiny", "差はほとんど無い"],
    ["unclear", "ぶれが大きく差ははっきりしない"],
  ],
);
// 札は chip の best・worst から judgeGap → judgeLabelKey で理由の鍵を決める（FactChips と同じ呼び方）
const keyOf = (c) => judgeLabelKey(judgeGap(c.best, c.worst), c.best, c.worst);
assert.equal(keyOf(by(chips, "boat_2")), "unclearTiny", "NC のボート2連率は差が5ポイント未満（件数は多い）");
assert.equal(C.factReason[keyOf(by(chips, "boat_2"))], "差はほとんど無い");
assert.ok(ncr.filter((c) => c.level === "unclear").every((c) => keyOf(c) === "unclearFew"), "NCR は少ない側が100件未満");
assert.equal(C.factReason[keyOf(by(ncr, "st_mean30"))], "件数が少なく差ははっきりしない");
assert.equal(keyOf(by(chips, "st_mean30")), "large", "unclear 以外の鍵は level のまま（理由の文は出さない）");
// 件数は足りる（300件ずつ）が差が5ポイント以上（diff は割合）でぶれ幅が重なる: 「ぶれが大きく」
const judgeMany = { level: "unclear", diff: 0.08 };
assert.equal(judgeLabelKey(judgeMany, [150, 300], [126, 300]), "unclear");
assert.equal(C.factReason[judgeLabelKey(judgeMany, [150, 300], [126, 300])], "ぶれが大きく差ははっきりしない");
assert.equal(judgeLabelKey(judgeMany, [150, 300], [10, 99]), "unclearFew", "少ない側が99件なら少ない");
assert.equal(judgeLabelKey({ level: "unclear", diff: 0.03 }, [150, 300], [140, 300]), "unclearTiny");

console.log("全ての検証に成功しました");
