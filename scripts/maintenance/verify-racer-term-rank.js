// 選手ページの全国順位の今期のタブの材料（選手1人1行・事故率の目安・全選手の上位20%の線）が、承認した決まりどおりであることを守る
//   - termRankRows: 層・グレードの行を選手ごとに足し、racer_period_stats と同じ列の名前で返す。出走0は外す。順位の計算にそのまま渡せる
//   - termAccidentRate: F・L1 20点（優勝戦30点）・S2 15点・S1・K1 10点・2本目以降の F +10点、小数第2位で切り捨て
//   - a1WinRateLine: 出走のある全選手の上から ceil(20%) 番目の勝率
//   - axisPos（racerRankView.js）: 線を本人の点と同じ軸に置ける
//   - termEndOf: 今期の終わりの日と残りの日数
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { A1_RULE, a1WinRateLine, termAccidentRate, termRankRows } from "../../src/pure/racerTermRank.js";
import { listedEntries, rankOf } from "../../src/pure/racerRank.js";

const codes = { p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, p6: 0, f: 0, l0: 0, l1: 0, k0: 0, k1: 0, s0: 0, s1: 0, s2: 0 };
const row = (id, over = {}) => ({ racer_id: id, race_grade: "ippan", is_final: false, ...codes, ...over });

test("termRankRows: 選手ごとに層・グレードの行を足し、勝率は加点込み、出走0は外す", () => {
  const rows = [
    row(10, { p1: 2, p2: 1 }), // 一般: 10+10+8 = 28点、3走
    row(10, { race_grade: "SG", is_final: true, p3: 1 }), // SG 優勝戦の3着: 6+2+1 = 9点
    row(20, { l0: 3, k0: 1 }), // 出走に数えない走だけ
  ];
  const out = termRankRows(rows);
  assert.equal(out.length, 1);
  const r = out[0];
  assert.equal(r.racer_id, 10);
  assert.equal(r.starts, 4);
  assert.equal(r.win_rate, 9.25); // (28+9)/4
  assert.equal(r.top2_rate, 75);
  assert.equal(r.top3_rate, 100);
  assert.equal(r.first_count, 2);
  assert.equal(r.second_count, 1);
  assert.equal(r.accident_rate, 0);
});

test("termRankRows: 順位の計算（racerRank.js）にそのまま渡せる", () => {
  const rows = [];
  for (let id = 1; id <= 3; id += 1) rows.push(row(id, { p1: 10 * id, p6: 40 - 10 * id }));
  const e = listedEntries("winRate", termRankRows(rows));
  assert.equal(e.length, 3);
  assert.deepEqual(rankOf("winRate", e, 3), { listed: true, rank: 1, tied: 1, of: 3, topPercent: 33.3 });
});

test("termRankRows: racer_id の無い行は黙って捨てず例外", () => {
  assert.throws(() => termRankRows([{ ...codes, race_grade: "ippan", is_final: false }]), /racer_id/);
});

test("termAccidentRate: 配点と2本目以降の F の加点、切り捨て", () => {
  assert.equal(termAccidentRate([row(1, { f: 1 })], 57), 0.35); // 20/57 = 0.3508
  assert.equal(termAccidentRate([row(1, { f: 2 })], 57), 0.87); // 20+20+10 = 50/57 = 0.877
  assert.equal(termAccidentRate([row(1, { is_final: true, l1: 1 })], 10), 3); // 優勝戦の L は30点
  assert.equal(termAccidentRate([row(1, { s2: 1, s1: 1, k1: 1 })], 35), 1); // 15+10+10
  assert.equal(termAccidentRate([row(1, { f: 2 })], 0), null);
  assert.equal(termAccidentRate([row(1)], 40), 0);
});

test("a1WinRateLine: 出走のある全選手の上から ceil(20%) 番目、勝率の無い選手は人数にだけ入る", () => {
  const rr = (win_rate) => ({ racer_id: 0, starts: 10, win_rate, top2_rate: 0, top3_rate: 0, first_count: 0, second_count: 0, third_count: 0, accident_rate: 0 });
  const rows = [8, 7, 6, 5, 4, 3, 2, 1, 0.5, 0.1].map(rr); // 10人 → 2番目
  assert.equal(a1WinRateLine(rows), 7);
  assert.equal(a1WinRateLine([...rows, rr(null)]), 6); // 11人 → ceil(2.2)=3番目
  assert.equal(a1WinRateLine([]), null);
  assert.equal(a1WinRateLine([rr(null)]), null);
  assert.equal(A1_RULE.minStarts, 90);
});

test("axisPos: 上位20%の線を、本人の点と同じ軸の上に置ける（良い側が1、軸の外は端）", async () => {
  const { axisPos, buildRankView } = await import("../../src/pure/racerRankView.js");
  const rows = [];
  for (let id = 1; id <= 200; id += 1) rows.push(row(id, { p1: id % 40, p6: 40 - (id % 40) }));
  const rr = termRankRows(rows);
  const view = buildRankView("winRate", rr, 5, { iterations: 20 });
  assert.equal(axisPos(view.axis, view.value), view.dot, "本人の値は本人の点と同じ位置");
  assert.equal(axisPos({ lo: 2, hi: 8, better: "max" }, 9), 1);
  assert.equal(axisPos({ lo: 2, hi: 8, better: "max" }, 5), 0.5);
  assert.equal(axisPos({ lo: 0.1, hi: 0.2, better: "min" }, 0.1), 1, "小さいほど良い指標は向きが逆");
});

test("termEndOf: 11/1 からの期は翌年4/30、5/1 からの期は10/31、残りの日数", async () => {
  const { termEndOf } = await import("../../src/pure/racerTermRank.js");
  assert.deepEqual(termEndOf("2026-11-01", "2026-12-21"), { end: "2027-04-30", days: 130 });
  assert.deepEqual(termEndOf("2026-05-01", "2026-10-31"), { end: "2026-10-31", days: 0 });
  assert.throws(() => termEndOf("2026-12-01", "2026-12-21"), /初日/);
});
