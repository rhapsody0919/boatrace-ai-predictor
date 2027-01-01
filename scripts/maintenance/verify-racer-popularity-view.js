// 「人気と実際の勝ち数」の画面の形（src/pure/racerPopularityView.js）を守る: 集計の行が無いと未読を分ける・数の取り方・期間の書き方。
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { longPeriod, shortPeriod, toPopularityView } from "../../src/pure/racerPopularityView.js";

const row = { racer_id: 1000, runs: 2, wins: 1, win_exp: "0.7500", top3: 2, top3_exp: 1.4, period_start: "2026-09-29", period_end: "2026-12-31" };

test("未読は null、読めたが集計の行が無いときは counted: false", () => {
  assert.equal(toPopularityView(null), null);
  assert.equal(toPopularityView(undefined), null);
  assert.deepEqual(toPopularityView([]), { counted: false });
  assert.deepEqual(toPopularityView([{ ...row, period_start: null, period_end: null }]), { counted: false });
  assert.deepEqual(toPopularityView([{ ...row, period_end: null }]), { counted: false });
  assert.equal(toPopularityView([row]).counted, true);
});

test("数は文字で来ても数にする。走が無い選手は runs 0 のまま持つ", () => {
  const view = toPopularityView([row, { ...row, racer_id: 2000, runs: 0, wins: 0, win_exp: 0, top3: 0, top3_exp: 0 }]);
  assert.deepEqual(view.byRacer.get(1000), { runs: 2, wins: 1, winExp: 0.75, top3: 2, top3Exp: 1.4 });
  assert.equal(view.byRacer.get(2000).runs, 0);
  assert.deepEqual([view.start, view.end], ["2026-09-29", "2026-12-31"]);
});

test("期間の書き方", () => {
  const same = { start: "2026-09-29", end: "2026-12-31" };
  assert.equal(shortPeriod(same), "9/29〜12/31");
  assert.equal(longPeriod(same), "2026/9/29〜12/31");
  assert.equal(longPeriod({ start: "2026-09-29", end: "2027-01-01" }), "2026/9/29〜2027/1/1");
});
