/**
 * verify-racer-rank-fetch.js — 選手ページの全選手の順位の材料（getAllRacersPeriodStatsForRank）が、
 * 1000行の上限で黙って切れず、失敗を「データなし」にしないことの確認。
 *
 * 確かめること（上限1000行の偽の PostgREST の上で。実 Supabase へは接続しない）:
 *   A. 1,650人（1000行を超える）の1期分を全件読み、他の期の行は混ぜない。.range() を使わない旧式なら1000行で切れる
 *   B. ちょうど1000人・0人でも、取りこぼし・無限ループにならない
 *   C. 取得の失敗は例外のまま上へ出る（空の配列にしない）
 */
import assert from "node:assert/strict";
import {
  createFakeSupabase,
  installLocalStorage,
  registerFakeServiceSupabase,
  setFakeSupabase,
} from "./verifyData/fakeServiceSupabase.js";

registerFakeServiceSupabase();
installLocalStorage();
const { getAllRacersPeriodStatsForRank } = await import(
  "../../src/services/racerQueries11.js"
);


// 結果は期ごとにキャッシュされるので、場面ごとに別の期の日付を使う
const DAYS = { many: "2026-12-17", exact: "2026-06-01", empty: "2025-12-01", fail: "2025-06-01" };
const rowsOf = (n, p) =>
  Array.from({ length: n }, (_, i) => ({
    racer_id: 1000 + i,
    period_year: p.periodYear,
    period_no: p.periodNo,
    win_rate: 5,
    starts: 100,
  }));
const fake = (tables, opts = {}) =>
  setFakeSupabase(createFakeSupabase(tables, { maxRows: 1000, scramble: true, ...opts }));

// A. 1,650人。ほかの期の行は混ざらない
// 期は公式の決め方: 1〜6月は(Y,1)＝前年5/1〜10/31、7〜12月は(Y,2)＝前年11/1〜翌4/30
const pMany = { periodYear: 2026, periodNo: 2, calcFrom: "2025-11-01", calcTo: "2026-04-30" };
const pExact = { periodYear: 2026, periodNo: 1, calcFrom: "2025-05-01", calcTo: "2025-10-31" };
const other = { periodYear: pMany.periodYear - 1, periodNo: pMany.periodNo };
fake({ racer_period_stats: [...rowsOf(1650, pMany), ...rowsOf(300, other)] });
const a = await getAllRacersPeriodStatsForRank(DAYS.many);
assert.equal(a.rows.length, 1650, "1000行で切れず1,650人を読む");
assert.equal(new Set(a.rows.map((r) => r.racer_id)).size, 1650, "ページの境目で重複・欠落しない");
assert.deepEqual(a.period, pMany, "12月は (Y,2) の期");

// 参考: .range() なしの旧式は1000行で切れる（だから輪が要る）
const naive = fake({ racer_period_stats: rowsOf(1650, pMany) });
assert.equal((await naive.from("racer_period_stats").select("*")).data.length, 1000);

// B. ちょうど1000人・0人
fake({ racer_period_stats: rowsOf(1000, pExact) });
assert.equal((await getAllRacersPeriodStatsForRank(DAYS.exact)).rows.length, 1000);
fake({ racer_period_stats: [] });
assert.equal((await getAllRacersPeriodStatsForRank(DAYS.empty)).rows.length, 0);

// C. 失敗は例外のまま（空にしない）
fake({ racer_period_stats: [] }, { failTables: new Map([["racer_period_stats", new Error("boom")]]) });
await assert.rejects(() => getAllRacersPeriodStatsForRank(DAYS.fail), /boom/);
assert.throws(() => getAllRacersPeriodStatsForRank(""), /期を決められない/);
assert.deepEqual((await getAllRacersPeriodStatsForRank("2026-07-01")).period, pMany, "7月1日から次の期");
assert.deepEqual((await getAllRacersPeriodStatsForRank("2026-06-30")).period, pExact, "6月30日までは前の期");
console.log("verify-racer-rank-fetch: OK");
