// スタートの速さランキングの画面用の純関数（src/pure/racerStRankingView.js）の振る舞いを守る:
// 軸の反転・端への丸め・帯の左右・全艇の平均・値の文字・名前と登録番号の絞り込み。
import assert from "node:assert/strict";
import {
  RANKING_AXES,
  axisPercent,
  bandSpan,
  fieldAverage,
  formatMetric,
  formatTick,
  matchesRankingQuery,
} from "../../src/pure/racerStRankingView.js";

const { top, st } = RANKING_AXES;
assert.equal(axisPercent(0.35, top), 50);
assert.equal(axisPercent(0.9, top), 100, "軸の端に収める");
assert.equal(axisPercent(0.05, st), 100, "平均STは小さいほど右（反転）");
assert.equal(axisPercent(0.25, st), 0);
const span = bandSpan([0.14, 0.21], st);
assert.ok(span.left < 100 && span.width > 0 && span.left + span.width <= 100, "反転でも帯は左が小さい位置");
assert.equal(bandSpan(null, top), null);

const rows = [
  { top_count: "10", st_sum: "9", ranked_runs: "40" },
  { top_count: "30", st_sum: "11", ranked_runs: "60" },
];
assert.equal(fieldAverage(rows, "top"), 0.4, "件数で重みを付けた平均（率の平均ではない）");
assert.equal(fieldAverage(rows, "st"), 0.2);
assert.equal(fieldAverage(rows, "rel"), 0);
assert.equal(fieldAverage([], "top"), null);

assert.equal(formatMetric("top", 0.5734), "57.3%");
assert.equal(formatMetric("st", 0.1056), "0.106");
assert.equal(formatMetric("rel", 0.0472), "0.047秒速い");
assert.equal(formatMetric("rel", -0.012), "0.012秒遅い");
assert.equal(formatMetric("rel", null), "—");
assert.equal(formatTick("top", 0.2), "20%");
assert.equal(formatTick("rel", 0), "0");

const item = { racerId: 4320 };
assert.ok(matchesRankingQuery(item, "野中 一平", ""));
assert.ok(matchesRankingQuery(item, "野中 一平", "野中一"), "空白を除いて比べる");
assert.ok(matchesRankingQuery(item, "野中 一平", "43"), "登録番号は前方一致");
assert.ok(!matchesRankingQuery(item, "野中 一平", "32"));
assert.ok(!matchesRankingQuery(item, "野中 一平", "白神"));
console.log("verify-racer-st-ranking-view: OK");
