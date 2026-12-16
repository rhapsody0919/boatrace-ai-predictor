#!/usr/bin/env node
/**
 * /ai-prediction の公開後の実績の材料（src/pure/aiPredictionLive.js）の振る舞いを守る。
 * Wilson の95%の幅（25件中17件が 48〜83%）、率を大きく出す条件（30日かつ艇ごとに250件以上）、日ごとの要約の合計、
 * 比べる相手が公開前の率（5号艇 73%・6号艇 68%）で全レースの平均でないこと、不正な件数・欠けた艇の値は投げる。
 * DB・ネットワークは使わない（関数を直に呼ぶ）。
 */
import assert from "node:assert/strict";
import { isRateReliable, liveSummary, pastRates, wilson95, LIVE_MIN_DAYS, LIVE_MIN_N } from "../../src/pure/aiPredictionLive.js";

const ci = wilson95(25, 17);
assert.equal(Math.round(ci.lo * 100), 48, "25件中17件の下限");
assert.equal(Math.round(ci.hi * 100), 83, "25件中17件の上限");
assert.equal(wilson95(0, 0), null, "0件は幅なし");
assert.ok(wilson95(10, 0).lo === 0 && wilson95(10, 10).hi === 1, "端は 0・1 に収める");
assert.throws(() => wilson95(5, 6), RangeError, "分子が分母を超える");
assert.throws(() => wilson95(-1, 0), RangeError, "負の件数");

assert.equal(isRateReliable({ days: LIVE_MIN_DAYS, n: LIVE_MIN_N }), true);
assert.equal(isRateReliable({ days: LIVE_MIN_DAYS - 1, n: 1000 }), false, "29日では大きく出さない");
assert.equal(isRateReliable({ days: 60, n: LIVE_MIN_N - 1 }), false, "249件では大きく出さない");

const past = pastRates();
assert.equal(Math.round(past[5] * 100), 73, "比べる相手は公開前の率（5号艇）");
assert.equal(Math.round(past[6] * 100), 68, "比べる相手は公開前の率（6号艇）");

const row = (date, a5, h5, a6, h6) => ({ race_date: date, boats: { 5: { alert_n: a5, alert_top3: h5, all_n: 999, all_top3: 1 }, 6: { alert_n: a6, alert_top3: h6, all_n: 999, all_top3: 1 } } });
const s = liveSummary([row("2026-12-13", 13, 8, 13, 8), row("2026-12-15", 4, 3, 4, 2), row("2026-12-14", 8, 6, 8, 5)]);
assert.equal(s.dayCount, 3);
assert.equal(s.full, false);
assert.deepEqual([s.from, s.to], ["2026-12-13", "2026-12-15"], "新しい日が先・期間は両端");
assert.deepEqual(s.days.map((d) => d.date), ["2026-12-15", "2026-12-14", "2026-12-13"]);
assert.deepEqual([s.boats[5].n, s.boats[5].hit], [25, 17], "合計は alert_n・alert_top3（all_* は使わない）");
assert.deepEqual([s.boats[6].n, s.boats[6].hit], [25, 15]);
assert.equal(s.boats[5].reliable, false, "3日分・25件は大きく出さない");

const many = Array.from({ length: 40 }, (_, i) => row(`2026-11-${String(i + 1).padStart(2, "0")}`, 8, 6, 8, 5));
assert.equal(liveSummary(many).dayCount, 30, "窓は30日");
assert.equal(liveSummary(many).full, true);
assert.equal(liveSummary([]).boats[5].rate, null, "0日は率なし");
assert.throws(() => liveSummary([{ race_date: "2026-12-13", boats: { 5: { alert_n: 1, alert_top3: 1 } } }]), RangeError, "6号艇の値が無い");

console.log("verify-ai-prediction-live: ok");
