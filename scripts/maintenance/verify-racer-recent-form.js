// 「直近30走の2連対率」の順位表（src/pure/racerRecentForm.js）の振る舞いを守る:
// 載せる線（走数・窓の古さ・前の1年・初走・版）、同じ率は同じ順位、級での絞り込み、0.1pt の桁での同順位。
import assert from "node:assert/strict";
import { buildRecentFormRanking, isListedRecentRow } from "../../src/pure/racerRecentForm.js";

const TODAY = "2026-12-17";
const row = (id, top2, extra = {}) => ({
  racer_id: id, racer_class: "A1", recent_runs: 30, recent_top2: top2, recent_course1: 6,
  recent_start: "2026-11-01", recent_end: "2026-12-10", prev_runs: 120, prev_top2: 48,
  first_run_date: "2019-04-01", window_size: 30, prev_days: 365, rule_version: 1, ...extra,
});

assert.equal(isListedRecentRow(row(1, 15), TODAY), true, "基本の行は載る");
assert.equal(isListedRecentRow(row(1, 15, { recent_runs: 29 }), TODAY), false, "30走に届かない");
assert.equal(isListedRecentRow(row(1, 15, { recent_start: "2026-06-01" }), TODAY), false, "窓の始まりが180日より古い");
assert.equal(isListedRecentRow(row(1, 15, { recent_start: "2026-06-20" }), TODAY), true, "180日ちょうどは載る");
assert.equal(isListedRecentRow(row(1, 15, { prev_runs: 89 }), TODAY), false, "前の1年が90走未満");
assert.equal(isListedRecentRow(row(1, 15, { first_run_date: "2025-01-01" }), TODAY), false, "初走から730日未満");
assert.equal(isListedRecentRow(row(1, 15, { rule_version: 2 }), TODAY), false, "古い版・別の版");
assert.equal(isListedRecentRow(row(1, 15, { window_size: 90 }), TODAY), false, "窓の大きさが違う");
assert.equal(isListedRecentRow(row(1, 15, { recent_start: null }), TODAY), false, "窓の始まりが無い");

const rows = [row(5, 20), row(2, 20), row(9, 25, { racer_class: "B1" }), row(7, 10, { recent_runs: 29 }), row(3, 12, { racer_class: null })];
const all = buildRecentFormRanking(rows, { today: TODAY });
assert.deepEqual(all.map((i) => [i.racerId, i.rank]), [[9, 1], [2, 2], [5, 2], [3, 4]], "同じ率は同じ順位、同じ順位の中は登録番号の順、載らない行は数えない");
assert.equal(all[0].rate, 25 / 30);
assert.equal(all[0].prevRate, 48 / 120, "前の1年の率は件数から出す");
assert.equal(all[0].course1Runs, 6);

const a1 = buildRecentFormRanking(rows, { today: TODAY, racerClass: "A1" });
assert.deepEqual(a1.map((i) => [i.racerId, i.rank]), [[2, 1], [5, 1]], "級で絞った中で順位を付け直す");
assert.deepEqual(buildRecentFormRanking(null, { today: TODAY }), [], "行が無ければ空");
console.log("verify-racer-recent-form: OK");
