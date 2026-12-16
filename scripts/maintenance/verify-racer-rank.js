// 選手ページの「全選手の中の順位」の順位・足切りの線・順位の幅が、承認した決まり（同じ値は同じ順位=min、線未満は母数に入れない、全員を同時に振り直した幅）どおりであることを守る
//   - listedEntries: 足切りの線未満・値なしの行は母数から外す（勝率・2連率・平均ST は30走、1コースは10走）
//   - rankOf: 良い向き（平均ST は小さい方が上）、画面の桁で丸めて同じ値は同じ順位（1, 2, 2, 4）と同率の人数
//   - rankInterval: 同じ入力で同じ幅、走数が少ないほど広い、順位は幅の中、対象外は null
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RANK_METRICS,
  listedEntries,
  rankInterval,
  rankOf,
} from "../../src/pure/racerRank.js";

const row = (id, over = {}) => ({
  racer_id: id,
  win_rate: 6,
  starts: 100,
  first_count: 20,
  second_count: 20,
  avg_st: 0.16,
  c1_entries: 40,
  c1_p1: 25,
  ...over,
});

test("足切りの線: 勝率は30走未満・値なしを母数から外し、1コースは10走から入れる", () => {
  const rows = [row(1), row(2, { starts: 29 }), row(3, { win_rate: null }), row(4, { c1_entries: 9 }), row(5, { c1_entries: 10, c1_p1: 5 })];
  assert.deepEqual(listedEntries("winRate", rows).map((e) => e.racerId), [1, 4, 5]);
  assert.deepEqual(listedEntries("course1Win", rows).map((e) => e.racerId), [1, 2, 3, 5]);
  assert.equal(RANK_METRICS.course1Win.minRuns, 10);
});

test("順位: 同じ値は同じ順位（1,2,2,4）、同率の人数を返す", () => {
  const rows = [row(1, { win_rate: 8 }), row(2, { win_rate: 7 }), row(3, { win_rate: 7.004 }), row(4, { win_rate: 6 })];
  const e = listedEntries("winRate", rows);
  assert.deepEqual(rankOf("winRate", e, 1), { listed: true, rank: 1, tied: 1, of: 4, topPercent: 25 });
  assert.equal(rankOf("winRate", e, 2).rank, 2);
  assert.equal(rankOf("winRate", e, 2).tied, 2); // 7.00 と 7.004 は画面の2桁で同じ
  assert.equal(rankOf("winRate", e, 3).rank, 2);
  assert.equal(rankOf("winRate", e, 4).rank, 4);
});

test("順位: 平均ST は小さい方が上。線に届かない選手は listed: false", () => {
  const rows = [row(1, { avg_st: 0.12 }), row(2, { avg_st: 0.18 }), row(3, { avg_st: 0.1, starts: 5 })];
  const e = listedEntries("avgSt", rows);
  assert.equal(rankOf("avgSt", e, 1).rank, 1);
  assert.equal(rankOf("avgSt", e, 2).rank, 2);
  assert.deepEqual(rankOf("avgSt", e, 3), { listed: false });
});

// 値が 6.0〜8.0 に散らばる200人。本人（id=0）の走数だけ変えて幅を比べる
const field = (myRuns) => {
  const rows = [row(0, { win_rate: 7, starts: myRuns, first_count: 30, second_count: 30 })];
  for (let i = 1; i <= 200; i += 1) rows.push(row(i, { win_rate: 6 + (i % 100) / 50, starts: 120 }));
  return rows;
};

test("順位の幅: 同じ入力で同じ幅、順位は幅の中、走数が少ないほど広い", () => {
  const few = listedEntries("winRate", field(30));
  const many = listedEntries("winRate", field(300));
  const a = rankInterval("winRate", few, 0);
  const b = rankInterval("winRate", few, 0);
  assert.deepEqual(a, b);
  const r = rankOf("winRate", few, 0).rank;
  assert.ok(a.low <= r + 5 && r - 5 <= a.high, `順位 ${r} が幅 ${a.low}〜${a.high} の近くにある`);
  const wide = (i) => i.high - i.low;
  assert.ok(wide(a) > wide(rankInterval("winRate", many, 0)), "走数30の幅は走数300より広い");
  assert.equal(rankInterval("winRate", few, 99999), null);
});

test("順位の幅: 率の指標（2連率）も同じ決まりで出る", () => {
  const rows = [];
  for (let i = 0; i < 100; i += 1) rows.push(row(i, { first_count: 10 + (i % 30), second_count: 15, starts: 100 }));
  const e = listedEntries("top2Rate", rows);
  const iv = rankInterval("top2Rate", e, 50);
  assert.ok(iv.low >= 1 && iv.high <= 100 && iv.low <= iv.high);
});
