#!/usr/bin/env node
/**
 * getVenueMotorStats（motorQueries3.js）が会場×日付の1回の取得で6艇を引き、1機ずつ引いた値と同じ行を返すことの振る舞いの試験。
 * 偽の supabase（verifyData/fakeServiceSupabase.js）の上でサービス層を直に呼ぶ。DB・ネットワーク・fs は使わない。
 *
 * 確かめること:
 *   - 同じ会場・日付の6機を同時に引くと、venue_motor_stats への問い合わせは2本（最新の取得日・その日の全行）で、motor_number で絞らない
 *     （中継 /api/sb の URL がモーター×日付ごとに分かれず CDN に当たる）
 *   - 値は「その機の asOfDate 以前で最新の行」（主キー (venue_code, motor_number, scraped_date)）。翌日の行は使わない
 *   - 会場の最新の取得日に行が無い機は null（前の日の行は入れ替え前の別のモーターでありうる。会場の順位と同じ扱い）。問い合わせは増やさない
 *   - 会場にその日以前の行が無ければ null
 *   - motor_number が null・undefined なら問い合わせず null（以前は motor_number=eq.null で 400）
 *   - 取得の失敗は { fetchFailed: true } で、キャッシュに残らない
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

const { getVenueMotorStats } = await import("../../src/services/motorQueries3.js");
const { clearCache } = await import("../../src/services/core.js");

const V = 4;
const row = (motor, date, raceCount) => ({
  venue_code: V,
  motor_number: motor,
  scraped_date: date,
  source_template: "standard",
  meet_count: 5,
  race_count: raceCount,
  final_count: 1,
  championship_count: 0,
  first_place_count: 2,
  second_place_count: 3,
  third_place_count: 4,
  win_rate: 5.5,
  top2_rate: 40,
  top3_rate: 55,
  accident_rate: 0,
  best_time: null,
  avg_exhibition_time: 6.8,
  stats_period_start: "2026-08-01",
  stats_period_end: date,
});

// 11/10 は 11〜15 号機の行。16 号機は 11/10 に欠け、11/08 の行だけある。11/12（翌日以降）の行は使わない
const MOTORS = [11, 12, 13, 14, 15, 16];
const tables = () => ({
  venue_motor_stats: [
    ...MOTORS.map((m) => row(m, "2026-11-08", 10 + m)),
    ...MOTORS.slice(0, 5).map((m) => row(m, "2026-11-10", 20 + m)),
    ...MOTORS.map((m) => row(m, "2026-11-12", 30 + m)),
    row(99, "2026-11-10", 1), // 他の機の行が混ざっても選ばない
  ],
});

const fake = setFakeSupabase(createFakeSupabase(tables(), { project: true }));
const reset = (fails) => {
  clearCache();
  fake.reset(tables(), fails);
  fake.calls.length = 0;
};

let count = 0;
async function test(name, fn) {
  await fn();
  count += 1;
  console.log(`ok - ${name}`);
}

await test("6機を同時に引くと問い合わせは2本で、motor_number で絞らない", async () => {
  reset();
  const out = await Promise.all(MOTORS.map((m) => getVenueMotorStats(V, m, "2026-11-11")));
  const calls = fake.calls.filter((c) => c.table === "venue_motor_stats");
  assert.equal(calls.length, 2, "会場の取得は2本（16 号機が欠けても増やさない）");
  assert.ok(calls.every((c) => !c.filters.some(([, col]) => col === "motor_number")), "motor_number で絞らない");
  assert.ok(calls.every((c) => c.filters.some(([op, col, v]) => op === "lte" && col === "scraped_date" && v === "2026-11-11")), "asOfDate より後を読まない");
  assert.deepEqual(out.slice(0, 5).map((o) => o.raceCount), [31, 32, 33, 34, 35], "その日以前で最新の行（翌日の行は使わない）");
  assert.ok(out.slice(0, 5).every((o) => o.scrapedDate === "2026-11-10"));
  assert.equal(out[5], null, "最新の取得日に居ない機は前の日の行に落とさず null");
});

await test("asOfDate なしは会場の最新の取得日の行", async () => {
  reset();
  const out = await getVenueMotorStats(V, 12);
  assert.equal(out.raceCount, 42);
  assert.equal(out.scrapedDate, "2026-11-12");
});

await test("会場にその日以前の行が無ければ null", async () => {
  reset();
  assert.equal(await getVenueMotorStats(V, 11, "2026-11-01"), null);
  assert.equal(await getVenueMotorStats(7, 11, "2026-11-11"), null);
});

await test("motor_number が null・undefined なら問い合わせず null", async () => {
  reset();
  assert.equal(await getVenueMotorStats(V, null, "2026-11-11"), null);
  assert.equal(await getVenueMotorStats(V, undefined), null);
  assert.equal(fake.calls.length, 0);
});

await test("取得の失敗は fetchFailed で、キャッシュに残らない", async () => {
  reset({ venue_motor_stats: { message: "stub" } });
  const original = console.error;
  console.error = () => {};
  try {
    assert.deepEqual(await getVenueMotorStats(V, 11, "2026-11-11"), { fetchFailed: true });
  } finally {
    console.error = original;
  }
  fake.reset(tables());
  assert.equal((await getVenueMotorStats(V, 11, "2026-11-11")).raceCount, 31);
});

console.log(`verify-venue-motor-stats-venue-fetch: ${count} 件 ok`);
