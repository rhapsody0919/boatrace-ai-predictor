/**
 * verify-racer-term-rank-fetch.js — 選手ページの全国順位の今期のタブの材料（getAllRacersTermStatsForRank）が、
 * 1000行の上限で黙って切れず、ほかの期の行を混ぜず、失敗を「データなし」にしないことの確認。
 *
 * 確かめること（上限1000行の偽の PostgREST の上で。実 Supabase へは接続しない）:
 *   A. 2,700行（1000行を超える）の今期を全件読み、前の期の行は混ぜない。今期の初日は 12月なら 11/01
 *   B. 0行でも無限ループにならない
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
const { getAllRacersTermStatsForRank } = await import("../../src/services/racerQueries11.js");

const GRADES = ["G1", "G3", "ippan"];
const rowsOf = (racers, termStart) =>
  Array.from({ length: racers }, (_, i) =>
    GRADES.map((g) => ({ racer_id: 3000 + i, term_start: termStart, era: "main", race_grade: g, is_final: false, p1: 1 })),
  ).flat();
const fake = (tables, opts = {}) =>
  setFakeSupabase(createFakeSupabase(tables, { maxRows: 1000, scramble: true, ...opts }));

// A. 900人×3行=2,700行。前の期（2026-05-01）の行は混ざらない
fake({ racer_term_stats: [...rowsOf(900, "2026-11-01"), ...rowsOf(400, "2026-05-01")] });
const a = await getAllRacersTermStatsForRank("2026-12-21");
assert.equal(a.termStart, "2026-11-01", "12月の今期は 11/01 から");
assert.equal(a.rows.length, 2700, "1000行で切れず2,700行を読む");
const keys = new Set(a.rows.map((r) => `${r.racer_id}-${r.race_grade}`));
assert.equal(keys.size, 2700, "ページの境目で重複・欠落しない");

// B. 0行（5月の今期は 05/01 から）
fake({ racer_term_stats: [] });
const b = await getAllRacersTermStatsForRank("2026-05-02");
assert.equal(b.termStart, "2026-05-01");
assert.equal(b.rows.length, 0);

// C. 失敗は例外のまま（空にしない）
fake({ racer_term_stats: [] }, { failTables: new Map([["racer_term_stats", new Error("boom")]]) });
await assert.rejects(() => getAllRacersTermStatsForRank("2026-04-30"), /boom/);
console.log("verify-racer-term-rank-fetch: OK");
