// スタートの速さランキングの載せる線・3指標・ぶれ幅・順位が、承認した決まり（直近90走・窓が365日以内・同じ値は同じ順位・コースの補正なし）どおりであることを守る
//   - isListedRow: 窓の大きさ90・数え方の版・90走そろう・順位の付いた走がある・窓の始まりが今日から365日以内
//   - rankingMetricsOf: 率は順位の付いた走が母数、ぶれ幅は Wilson（率）と正規の近似（平均）、二乗の合計が無ければ幅は無い
//   - buildStRanking: 指標ごとの良い向き、出す桁で丸めて同じ値は同じ順位（1, 2, 2, 4）、同じ順位の中は登録番号の順、級で絞ると順位を付け直す
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RANKING_RULE_VERSION,
  RANKING_WINDOW,
  buildStRanking,
  isListedRow,
  rankingMetricsOf,
} from "../../src/pure/racerStRanking.js";

const TODAY = "2026-12-11";
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≒ ${b}`);

// n 走の ST がすべて st、相手との差がすべて rel の行（二乗の合計もそれに合わせる）
const row = (racerId, over = {}) => {
  const n = over.ranked_runs ?? 88;
  const st = over.st ?? 0.15;
  const rel = over.rel ?? 0.01;
  return {
    racer_id: racerId,
    racer_class: "A1",
    window_runs: 90,
    ranked_runs: n,
    top_count: 20,
    rank_sum: 3 * n,
    st_sum: st * n,
    st_sumsq: st * st * n,
    rel_sum: rel * n,
    rel_sumsq: rel * rel * n,
    rel_runs: n,
    course1_runs: 15,
    window_start: "2026-07-01",
    window_end: "2026-12-10",
    window_size: RANKING_WINDOW,
    rule_version: RANKING_RULE_VERSION,
    ...over,
  };
};

test("載せるのは、窓90・今の版・90走そろい・順位の付いた走があり・窓の始まりが365日以内の行だけ", () => {
  assert.equal(isListedRow(row(1), TODAY), true);
  assert.equal(isListedRow(row(1, { window_runs: 89 }), TODAY), false, "90走に足りない");
  assert.equal(isListedRow(row(1, { window_size: 30 }), TODAY), false, "窓の大きさが違う");
  assert.equal(isListedRow(row(1, { rule_version: RANKING_RULE_VERSION + 1 }), TODAY), false, "数え方の版が違う");
  assert.equal(isListedRow(row(1, { ranked_runs: 0 }), TODAY), false, "順位の付いた走が無い");
  assert.equal(isListedRow(row(1, { window_start: "2025-12-11" }), TODAY), true, "ちょうど365日前は載せる");
  assert.equal(isListedRow(row(1, { window_start: "2025-12-10" }), TODAY), false, "366日前は載せない");
  assert.equal(isListedRow(row(1, { window_start: null }), TODAY), false);
});

test("率と平均の母数は順位の付いた走、相手との差の母数は相手のいた走", () => {
  const m = rankingMetricsOf(row(7, { ranked_runs: 80, top_count: 40, course1_runs: 20, rel_runs: 79, rel_sum: 0.79 }));
  close(m.top, 0.5);
  close(m.st, 0.15);
  close(m.rel, 0.01);
  close(m.course1Rate, 0.25);
  assert.equal(m.runs, 90);
  assert.equal(m.n, 80);
  assert.equal(m.relN, 79);
});

test("ぶれ幅: 率は Wilson、平均は ST のばらつきから。二乗の合計が無ければ幅は出さない", () => {
  const m = rankingMetricsOf(row(1, { ranked_runs: 90, top_count: 45 }));
  close(m.topInterval[0], 0.3987, 1e-3);
  close(m.topInterval[1], 0.6013, 1e-3);
  // 全部の走が同じ ST ならばらつきは0で、幅は点になる
  close(m.stInterval[0], 0.15);
  close(m.stInterval[1], 0.15);
  // 半分が 0.10・半分が 0.20（n=90）: 平均 0.15、標本 SD は約 0.0503、幅は ±1.96×SD/√90 ≒ ±0.0104
  const spread = rankingMetricsOf(row(1, { ranked_runs: 90, st_sum: 13.5, st_sumsq: 45 * 0.01 + 45 * 0.04 }));
  close(spread.st, 0.15);
  close(spread.stInterval[1] - spread.st, 0.0104, 2e-4);
  assert.equal(rankingMetricsOf(row(1, { st_sumsq: null })).stInterval, null);
  assert.equal(rankingMetricsOf(row(1, { rel_runs: 0, rel_sum: 0 })).rel, null);
});

test("トップスタート率は高い順、出す桁で同じ値は同じ順位（1, 2, 2, 4）、同じ順位の中は登録番号の順", () => {
  const rows = [
    row(30, { ranked_runs: 90, top_count: 46 }), // 51.1%
    row(10, { ranked_runs: 90, top_count: 51 }), // 56.7%
    row(20, { ranked_runs: 90, top_count: 46 }), // 51.1%
    row(40, { ranked_runs: 88, top_count: 45 }), // 51.136…% は出す桁で 51.1% → 同じ順位
    row(50, { ranked_runs: 90, top_count: 40 }), // 44.4%
    row(60, { window_runs: 50 }), // 載せない
  ];
  const out = buildStRanking(rows, { metric: "top", today: TODAY });
  assert.deepEqual(out.map((m) => [m.racerId, m.rank]), [[10, 1], [20, 2], [30, 2], [40, 2], [50, 5]]);
});

test("平均ST は小さい順、相手との差は大きい順。相手のいない走だけの選手は相手との差の表から外す", () => {
  const rows = [row(1, { st: 0.13, rel: 0.02 }), row(2, { st: 0.11, rel: 0.04 }), row(3, { st: 0.12, rel_runs: 0, rel_sum: 0 })];
  assert.deepEqual(buildStRanking(rows, { metric: "st", today: TODAY }).map((m) => m.racerId), [2, 3, 1]);
  assert.deepEqual(buildStRanking(rows, { metric: "rel", today: TODAY }).map((m) => m.racerId), [2, 1]);
});

test("級で絞ると、絞った中で順位を付け直す。知らない指標は投げる", () => {
  const rows = [
    row(1, { racer_class: "A1", top_count: 50 }),
    row(2, { racer_class: "B1", top_count: 40 }),
    row(3, { racer_class: "B1", top_count: 30 }),
  ];
  assert.deepEqual(buildStRanking(rows, { today: TODAY, racerClass: "B1" }).map((m) => [m.racerId, m.rank]), [[2, 1], [3, 2]]);
  assert.throws(() => buildStRanking(rows, { metric: "x", today: TODAY }), /知らない指標/);
});
