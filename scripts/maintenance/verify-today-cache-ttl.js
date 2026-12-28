#!/usr/bin/env node
/**
 * verify-today-cache-ttl.js - 当日の欠場・進入・オッズ・結果がブラウザの置き場から古いまま出ないこと、重い集計の読みが増えないことを、キーの時間で照らす。
 */

import {
  CACHE_TTL,
  PAST_RACE_CACHE_TTL,
  TODAY_CACHE_TTL,
  cacheTtlMs,
} from "../../src/pure/cacheTtl.js";

let failed = 0;
function check(name, actual, expected) {
  if (actual === expected) return;
  failed += 1;
  console.error(`NG ${name}: ${actual}（期待 ${expected}）`);
}

const jst = (text) => Date.parse(`${text}+09:00`);
const NOON = jst("2026-12-28T12:00:00");
const ttl = (key, explicit, storedAt = NOON, now = NOON) =>
  cacheTtlMs(key, storedAt, now, explicit);

check("当日は60秒", TODAY_CACHE_TTL, 60_000);
for (const key of [
  "predictions-2026-12-28",
  "predictions-light-2026-12-28",
  "races-2026-12-28",
  "race-entries-detail-v2-2026-12-28-04-07",
  "race-entry-official-rates-v2-2026-12-28-04-07",
  "race-entry-racers-2026-12-28-04-07",
  "race-entry-weights-2026-12-28-04-07",
  "race-exhibition-basics-2026-12-28-04-07",
  "race-exhibition-time-breakdown-2026-12-28-04-07",
  "original-exhibition-2026-12-28-04-07",
  "race-motor-maintenance-v4-2026-12-28-04-07",
  "race-result-summary-2026-12-28-04-07",
]) {
  check(`変わる物 ${key}`, ttl(key), TODAY_CACHE_TTL);
}
check("当日のオッズの3分も60秒", ttl("race-odds-final-v1-2026-12-28-04-07", 180_000), TODAY_CACHE_TTL);
check("当日の推移の3分も60秒", ttl("race-odds-snapshots-v2-2026-12-28-04-07", 180_000), TODAY_CACHE_TTL);
check("短い明示（読み直しの0）は残す", ttl("race-odds-snapshots-v2-2026-12-28-04-07", 0), 0);

for (const key of [
  "race-technique-profile-breakdown-2026-12-28-04-07",
  "race-racer-boat-return-rate-v2-2026-12-28-04-07",
  "race-st-predictability-v2-2026-12-28-04-07",
  "motor-power-indexes-v1-4-11.12-90-2026-12-28-04-07",
  "race-motor-breakdown-v12-recalc-4-90-2026-12-28-04-07",
  "meet-scoreboard-v32-2026-12-28-04-07",
  "course-rate-baseline-v1-2026-12-28",
]) {
  check(`重い読みは当日でも30分のまま ${key}`, ttl(key), CACHE_TTL);
}

check("過去のレースは7日", ttl("race-result-summary-2026-12-27-04-07"), PAST_RACE_CACHE_TTL);
check("過去の明示の時間は残す", ttl("morning-digest-2026-12-27", PAST_RACE_CACHE_TTL), PAST_RACE_CACHE_TTL);
check("過去の日付だけのキーは30分のまま", ttl("predictions-2026-12-27"), CACHE_TTL);
check("日付の無いキーは30分", ttl("racer-st-ranking-v1"), CACHE_TTL);
check("日付の無いキーの明示は残す", ttl("accuracy", 86_400_000), 86_400_000);
check("先の日のレースは30分のまま", ttl("race-entries-detail-v2-2026-12-29-04-07"), CACHE_TTL);

// 日付の区切りは JST（UTC ではまだ前の日の 00:00〜09:00）
const early = jst("2026-12-28T00:00:30");
check("JST 0時過ぎの当日は60秒", ttl("races-2026-12-28", undefined, early, early), TODAY_CACHE_TTL);

// 日付替わり: 当日（や前日）に置いた値を、翌日に長い時間へ延ばさない
const lateNight = jst("2026-12-28T23:59:50");
const nextDay = jst("2026-12-29T00:00:10");
for (const key of ["race-result-summary-2026-12-28-23-12", "predictions-2026-12-28"]) {
  check(`日付をまたいだ ${key}`, ttl(key, undefined, lateNight, nextDay), TODAY_CACHE_TTL);
}
check("前の日に置いた値を、レースの翌日に7日へ延ばさない",
  ttl("race-entries-detail-v2-2026-12-28-04-07", undefined, jst("2026-12-27T20:00:00"), nextDay), TODAY_CACHE_TTL);
check("重いキーは日をまたいでも30分（7日へ延ばさない）",
  ttl("race-technique-profile-breakdown-2026-12-28-23-12", undefined, lateNight, nextDay), CACHE_TTL);
check("明示の7日も同じ（日付をまたいだ morning-digest）",
  ttl("morning-digest-2026-12-28", PAST_RACE_CACHE_TTL, lateNight, nextDay), CACHE_TTL);
check("日付が変わった後に置いた値は7日", ttl("race-result-summary-2026-12-28-23-12", undefined, nextDay, nextDay), PAST_RACE_CACHE_TTL);

if (failed > 0) {
  console.error(`verify-today-cache-ttl: ${failed} 件の失敗`);
  process.exit(1);
}
console.log("verify-today-cache-ttl: OK");
