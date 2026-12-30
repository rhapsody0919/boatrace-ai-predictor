#!/usr/bin/env node
/**
 * レース詳細の最初の数字が待つ読みのうち、互いに依らない2本を並べて始めること（直列に戻すと DB への往復1回ぶん遅れる）を守る。
 *
 * getRacerPeriodStats（期の行と、取り込み済みの判定）と getRaceOfficialAvgSt（節と、出走の行）。
 * 偽の supabase の上でサービス層を直に呼び、返事を止めたまま始まった表を見る。DB・ネットワーク・fs は使わない。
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

const { getRacerPeriodStats } = await import("../../src/services/racerQueries4.js");
const { getRaceOfficialAvgSt } = await import("../../src/services/raceQueries2.js");

// どの読みにも返事をせず、返事を待ち始めた表だけを数える
const fake = setFakeSupabase(createFakeSupabase({}));
const started = [];
const original = fake.from.bind(fake);
fake.from = (table) => {
  const query = original(table);
  query.then = () => started.push(table);
  return query;
};

const startedBy = async (call) => {
  started.length = 0;
  call().catch(() => {});
  await new Promise((resolve) => setImmediate(resolve));
  return [...started].sort();
};

assert.deepEqual(await startedBy(() => getRacerPeriodStats([4444, 4445], "2026-12-21")), [
  "racer_period_stats",
  "racer_period_stats",
]);
assert.deepEqual(await startedBy(() => getRaceOfficialAvgSt("2026-12-21-12-11")), ["race_entries", "race_series"]);

console.log("OK: レース詳細の独立した読みは並べて始める");
process.exit(0);
