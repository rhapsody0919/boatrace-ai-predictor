/**
 * verify-assist-fact-chip-rank.js - 思考アシストの「差がつく材料」の札が、今日の6艇の順位（6艇中◯位）・全体との差・金の線の出し分けを
 * 正しく持つことを見る（G1 束10a。assistSummary.factChips・factDiffPoints と ASSIST_COPY の札の文）。
 * 固定データは 2026-10-06 徳山10R（準優勝戦・1号艇B1）の本番 v16 応答（e2e/thinking-assist-fixture.json.gz）。
 *
 * 実行: node scripts/maintenance/verify-assist-fact-chip-rank.js
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import {
  factChips,
  factDiffPoints,
  factsScope,
} from "../../src/utils/assistSummary.js";
import { ASSIST_COPY as C } from "../../src/data/thinkingAssistCopy.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(
  zlib.gunzipSync(
    fs.readFileSync(
      path.join(here, "../../e2e/thinking-assist-fixture.json.gz"),
    ),
  ),
);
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
  "5艇中5位（一番低い）",
);

// 欠場で5艇になる: of は値のある艇の数。6号艇の平均ST を欠いた日
const five = structuredClone(today);
five.items.st_mean30.values[5] = null;
const st5 = by(chipsOf(five), "st_mean30");
assert.equal(st5.rank.of, 5, "欠場で5艇なら「5艇中」");
assert.match(C.factRank(st5.rank, null), /^5艇中/);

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
  C.factValue(54, 380, "42.3"),
  "380件中 54%（全体 42.3%）",
  "1着は着順を添えない",
);
assert.equal(
  C.factValue(77, 22, "69.7", 2),
  "22件中 2着以内 77%（全体 69.7%）",
  "2着以内・3着以内は着順を添える",
);

console.log("全ての検証に成功しました");
