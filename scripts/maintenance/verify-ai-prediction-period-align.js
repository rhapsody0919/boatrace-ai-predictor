/**
 * 守るもの: /ai-prediction の「公開後の実績」と「当たった割合」が同じ直近30日の窓から作られ（31行を渡しても両方30日）、
 * picks が欠けた日があれば当たった割合の日数だけが減ること。公開前の期間の文字が OUTER_ALERT_PAST_PERIOD から作られること。
 */
import assert from "node:assert/strict";
import { liveSummary, pastPeriodText } from "../../src/pure/aiPredictionLive.js";
import { TRIFECTA_ORDER } from "../../src/pure/outerAlertTrifecta.js";
import { picksOfDay } from "../../src/pure/aiTabPicks.js";
import { picksView } from "../../src/pure/aiPredictionPicksView.js";

const flat = {
  p_win: [0.4, 0.2, 0.1, 0.1, 0.1, 0.1],
  p_top2: [0.5, 0.4, 0.3, 0.3, 0.3, 0.3],
  p_top3: [0.6, 0.5, 0.5, 0.4, 0.4, 0.4],
  p_trifecta: TRIFECTA_ORDER.map(() => 1 / 120),
  model_version: "m1",
};
const picks = () => picksOfDay(Array.from({ length: 3 }, () => ({ finishOrder: [1, 2, 3, 4, 5, 6], prediction: flat })));
const boats = { 5: { alert_n: 4, alert_top3: 3 }, 6: { alert_n: 4, alert_top3: 2 } };
const day = (i, withPicks = true) => {
  const d = new Date(Date.UTC(2026, 11, 20) - i * 86400000).toISOString().slice(0, 10);
  return { race_date: d, boats, picks: withPicks ? picks() : null };
};

const rows31 = Array.from({ length: 31 }, (_, i) => day(i));
const live = liveSummary(rows31);
const view = picksView(rows31);
assert.equal(live.dayCount, 30, "公開後の実績は30日");
assert.equal(view.days, 30, "当たった割合も30日（31行を渡しても）");
assert.equal(view.from, live.from, "始まりの日が同じ");
assert.equal(view.to, live.to, "終わりの日が同じ");

const gap = rows31.map((r, i) => (i === 5 ? { ...r, picks: null } : r));
const viewGap = picksView(gap);
assert.equal(viewGap.days, 29, "picks が欠けた日は数えない（札が実際の日数を言う）");
assert.equal(liveSummary(gap).dayCount, 30, "公開後の実績の日数は変わらない");
assert.equal(picksView(rows31.slice(0, 3)).days, 3, "30日に満たなければある分だけ");
assert.equal(picksView(rows31, 7).days, 7, "窓は引数で替えられる");

assert.equal(pastPeriodText(), "2024年1月〜2025年12月2日", "画面の文言は変えない");
assert.equal(pastPeriodText({ from: "2024-01-01", to: "2025-12-02" }), "2024年1月〜2025年12月2日");
console.log("verify-ai-prediction-period-align: OK");
