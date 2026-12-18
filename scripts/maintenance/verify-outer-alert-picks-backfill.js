#!/usr/bin/env node
/**
 * AI予想タブの当たりの日ごとの件数（outer_alert_daily.picks）の、朝のジョブの数え方（picksOf）と過去分の CLI の計画（planPicksBackfill）を守る。
 * DB・ネットワークは使わない（純粋関数を直に呼ぶ）。
 *
 * 確かめること:
 *   - picksOf は予想の行があり、返還・欠場・1〜3着がそろわない・結果の無いレースを数えない（n に入れない）
 *   - 予想の行が無い日は書かない（skipped）。予想のある日は picks を作る
 *   - 変わらない行は書かない（2回目の計画は書く行が0）。値が違う行は書く
 *   - p_trifecta が欠けた予想は RangeError で止まる（黙って0にしない）。予想はあるのに race_facts が0件の日は止まる
 */
import assert from "node:assert/strict";
import { TRIFECTA_ORDER } from "../../src/pure/outerAlertTrifecta.js";
import { picksOf } from "../daily/generate-rookie-daily.js";
import { planPicksBackfill } from "./backfill-outer-alert-picks.js";

const flat = { p_win: [0.3, 0.3, 0.1, 0.1, 0.1, 0.1], p_top2: [0.4, 0.4, 0.3, 0.3, 0.3, 0.3], p_top3: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5], p_trifecta: TRIFECTA_ORDER.map(() => 1 / 120) };
const pred = (race_id, extra = {}) => ({ race_id, ...flat, ...extra });
const fact = (race_id, extra = {}) => ({ race_id, has_result: true, finish_order: [1, 2, 3, 4, 5, 6], refund_boats: [], ...extra });

// picksOf: 数える2レース + 返還 + 結果なし + 3着がそろわない + 予想なし
const facts = [
  fact("2026-12-10-02-01"),
  fact("2026-12-10-02-02", { finish_order: [2, 1, 3, 4, 5, 6] }),
  fact("2026-12-10-02-03", { refund_boats: [3] }),
  fact("2026-12-10-02-04", { has_result: false, finish_order: null }),
  fact("2026-12-10-02-05", { finish_order: [1, 2, null, 4, 5, 6] }),
  fact("2026-12-10-02-06"),
];
const predictions = ["01", "02", "03", "04", "05"].map((n) => pred(`2026-12-10-02-${n}`));
const picks = picksOf({ facts, predictions });
assert.equal(picks.n, 2, "予想があり、除かれないのは 01 と 02 だけ（06 は予想なし）");
assert.deepEqual(picks.fav, { win: 1, top2: 2, top3: 2 }, "本命は同点で1号艇。01 は1着、02 は2着");

// planPicksBackfill
const existing = [
  { race_date: "2026-12-05", picks: null },
  { race_date: "2026-12-10", picks: null },
];
const plan1 = planPicksBackfill({ facts, predictions, existing });
assert.deepEqual(plan1.skipped, ["2026-12-05"], "予想の行が無い日は書かない");
assert.equal(plan1.toWrite.length, 1);
assert.equal(plan1.toWrite[0].race_date, "2026-12-10");
assert.deepEqual(plan1.toWrite[0].picks, picks);

const plan2 = planPicksBackfill({ facts, predictions, existing: [existing[0], { race_date: "2026-12-10", picks }] });
assert.equal(plan2.toWrite.length, 0, "変わらない行は書かない");
assert.equal(plan2.stats.unchanged, 1);

const stale = { ...picks, n: 5 };
assert.equal(planPicksBackfill({ facts, predictions, existing: [{ race_date: "2026-12-10", picks: stale }] }).toWrite.length, 1, "値が違う行は書く");

// 止まる場合
assert.throws(() => planPicksBackfill({ facts, predictions: [pred("2026-12-10-02-01", { p_trifecta: undefined })], existing }), RangeError);
assert.throws(() => planPicksBackfill({ facts: [], predictions, existing }), /race_facts が0件/);

console.log("verify-outer-alert-picks-backfill: すべて通った");
