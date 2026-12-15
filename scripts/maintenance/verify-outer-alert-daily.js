// 5・6号艇アラートの前日の要約（generate-rookie-daily.js）が、返還・結果なし・1〜3着のそろわないレースを母数から除き、アラートの全件を除外の印つきで残し、較正と新人の月の平均を db-draft の定義どおりに数える（plan §4・§5、研究の alert.py の prep）
// - 全レースの n は数えるレースの数、3着内は finish_order の頭3つにその艇があるか
// - アラートは帯のある艇ごとに1行。除くレースは excluded=true で残し n に数えない。facts に無いレースも excluded
// - 較正: 0.1 刻みの10の帯（最後の帯だけ 1.0 を含む）。top3 は新人の艇も含めて6艇すべて p_top3（C1）、top2・win は新人の艇を除く
// - 新人の走: 登番 > 5069 で最初の走から730日以内（初出の日は0日）。has_result のレースの走を全部数える。月の平均は日ごとの足し上げ
// 外部接続なし
import assert from "node:assert/strict";
import { calibBins, isExcluded, monthlyAvgOf, rookieDayOf, summarizeDay } from "../daily/generate-rookie-daily.js";

const f = (race_id, finish_order, extra = {}) => ({ race_id, has_result: true, finish_order, refund_boats: null, ...extra });
assert.equal(isExcluded(f("a", [1, 2, 3, 4, 5, 6])), false);
assert.equal(isExcluded(f("a", [1, 2, 3, 4, 5, 6], { has_result: false })), true, "結果なし");
assert.equal(isExcluded(f("a", [1, 2, 3, 4, 5, null], { refund_boats: [6] })), true, "返還");
assert.equal(isExcluded(f("a", [1, 2, null, null, null, null])), true, "1〜3着がそろわない");
assert.equal(isExcluded(f("a", [1, 2, 3, null, null, null])), false, "4着以下の欠けは数える");
assert.equal(isExcluded(f("a", null)), true);

const facts = [
  f("2026-12-09-01-01", [5, 1, 2, 3, 4, 6]), // 5 が1着
  f("2026-12-09-01-02", [1, 6, 2, 3, 4, 5]), // 6 が2着
  f("2026-12-09-01-03", [1, 2, 3, 4, 5, 6], { refund_boats: [4] }), // 返還で除く
  f("2026-12-09-01-04", [1, 2, 3, 5, 6, 4]), // 5・6 は3着外
];
const predictions = [
  { race_id: "2026-12-09-01-01", alert5_band: 2, alert6_band: null },
  { race_id: "2026-12-09-01-02", alert5_band: null, alert6_band: 0 },
  { race_id: "2026-12-09-01-03", alert5_band: 1, alert6_band: 1 },
  { race_id: "2026-12-09-01-04", alert5_band: 0, alert6_band: null },
  { race_id: "2026-12-09-02-01", alert5_band: 0, alert6_band: null }, // facts に無い（中止）
  { race_id: "2026-12-09-01-05", alert5_band: null, alert6_band: null },
];
const { boats, alerts, calib } = summarizeDay({ facts, predictions });
assert.deepEqual(boats["5"], { all_n: 3, all_top3: 1, alert_n: 2, alert_top3: 1 });
assert.deepEqual(boats["6"], { all_n: 3, all_top3: 1, alert_n: 1, alert_top3: 1 });
assert.deepEqual(alerts, [
  { race_id: "2026-12-09-01-01", boat: 5, band: 2, pos: 1, excluded: false },
  { race_id: "2026-12-09-01-02", boat: 6, band: 0, pos: 2, excluded: false },
  { race_id: "2026-12-09-01-03", boat: 5, band: 1, pos: 5, excluded: true },
  { race_id: "2026-12-09-01-03", boat: 6, band: 1, pos: 6, excluded: true },
  { race_id: "2026-12-09-01-04", boat: 5, band: 0, pos: 4, excluded: false },
  { race_id: "2026-12-09-02-01", boat: 5, band: 0, pos: null, excluded: true },
], "外れも除いた行も全件、race_id・艇の順");
assert.deepEqual(summarizeDay({ facts, predictions: [] }).alerts, [], "アラートの無い日");

// 較正の帯
const bins = calibBins([[0, true], [0.0999, false], [0.1, true], [0.95, true], [1, false], [null, true], [NaN, true]]);
assert.deepEqual(bins.map((b) => b.n), [2, 1, 0, 0, 0, 0, 0, 0, 0, 2], "lo ≤ p < hi、1.0 は最後の帯、数でない値は数えない");
assert.deepEqual(bins.map((b) => b.hit), [1, 1, 0, 0, 0, 0, 0, 0, 0, 1]);
assert.equal(bins[9].hi, 1);

// 較正の母数と新人の扱い（1レース、2号艇が新人）
const p6 = (v) => [v, v, v, v, v, v];
const one = summarizeDay({
  facts: [f("2026-12-09-03-01", [2, 1, 3, 4, 5, 6]), f("2026-12-09-03-02", [1, 2, 3, 4, 5, 6], { refund_boats: [1] })],
  predictions: [
    { race_id: "2026-12-09-03-01", alert5_band: null, alert6_band: null, p_win: p6(0.15), p_top2: p6(0.35), p_top3: p6(0.55), p_top3_rookie: [null, 0.05, null, null, null, null] },
    { race_id: "2026-12-09-03-02", alert5_band: null, alert6_band: null, p_win: p6(0.15), p_top2: p6(0.35), p_top3: p6(0.55), p_top3_rookie: p6(null) },
  ],
}).calib;
assert.deepEqual(one.top3.map((b) => [b.n, b.hit]).filter(([n]) => n), [[6, 3]], "新人の艇も p_top3 の帯（p_top3_rookie は使わない）、返還のレースは数えない");
assert.deepEqual(one.top2.map((b) => [b.n, b.hit]).filter(([n]) => n), [[5, 1]], "top2 は新人の艇を除く（1号艇が2着）");
assert.deepEqual(one.win.map((b) => [b.n, b.hit]).filter(([n]) => n), [[5, 0]], "win は新人の艇を除く（1着は新人の2号艇）");
assert.equal(calib.top3.reduce((a, b) => a + b.n, 0), 0, "見込みの値が無い行は数えない");

// 新人の走
const rookieFacts = [
  { ...f("2026-12-09-04-01", [3, 1, 2, 4, 5, 6]), racer_ids: [4000, 5100, 5200, 5300, 5069, null] },
  { ...f("2026-12-09-04-02", null, { has_result: false }), racer_ids: [5100, 5200, 5300, 4001, 4002, 4003] },
];
const firstRun = new Map([[5100, "2024-12-09"], [5200, "2024-12-08"]]); // 5100 は730日ちょうど、5200 は731日、5300 は初出
assert.deepEqual(rookieDayOf(rookieFacts, firstRun, "2026-12-09"), { n: 2, top3: 1 }, "5100（2号艇・3着）と 5300（4号艇・4着）。5200・5069・結果なしは数えない");
assert.deepEqual(monthlyAvgOf([
  { race_date: "2026-11-30", rookie_day: { n: 3, top3: 1 } },
  { race_date: "2026-12-01", rookie_day: { n: 2, top3: 1 } },
  { race_date: "2026-11-01", rookie_day: { n: 1, top3: 0 } },
  { race_date: "2026-12-02", rookie_day: null },
]), [{ m: "2026-11", n: 4, top3: 1 }, { m: "2026-12", n: 2, top3: 1 }]);

console.log("verify-outer-alert-daily: OK");
