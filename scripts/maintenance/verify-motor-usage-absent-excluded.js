#!/usr/bin/env node
/**
 * モーターの使用履歴（getMotorUsageHistory）の節ごとの2連率の分母が、進入コース別（getMotorWakuStats）と同じ「結果の出たレースで進入コースのある走」で、欠場を数えないこと（E-17、definition-unify §1.3）
 *
 * 前は欠場（進入コースが無い）も結果の出たレースなら分母に入れ、同じモーターの2連率がドリルダウンの中で食い違った。
 * F・失格など進入して着順の付かない走は今までどおり分母に残す。偽の supabase の上でサービス層を呼ぶ。DB・通信なし。
 */
import assert from "node:assert/strict";
import {
  createFakeSupabase,
  installLocalStorage,
  registerFakeServiceSupabase,
  setFakeSupabase,
} from "./verifyData/fakeServiceSupabase.js";
import {
  M,
  V,
  ent,
  race,
  resultOf,
  startRows,
} from "./verifyData/motorWorldRows.js";

registerFakeServiceSupabase();
const fake = setFakeSupabase(
  createFakeSupabase({}, { scramble: true, project: true }),
);
installLocalStorage();
console.log = console.error = console.warn = () => {};
const say = process.stdout.write.bind(process.stdout);

const { getTodayJST } = await import("../../src/utils/dateUtils.js");
const { getMotorUsageHistory } =
  await import("../../src/services/motorQueries2.js");
const { getMotorWakuStats } =
  await import("../../src/services/motorQueries5.js");

const T = getTodayJST();
const day = (n) =>
  new Date(new Date(`${T}T00:00:00Z`).getTime() + n * 86400000)
    .toISOString()
    .slice(0, 10);
const rid = (n, no) =>
  `${day(n)}-${String(V).padStart(2, "0")}-${String(no).padStart(2, "0")}`;
const course = (boats) =>
  Object.fromEntries(
    [1, 2, 3, 4, 5, 6].map((b) => [
      `actual_course_${b}`,
      boats.includes(b) ? b : null,
    ]),
  );

// 選手11が3日続けて艇1でこのモーターに乗った節。1日目は1着、2日目は欠場（進入コースなし）、3日目は F（進入して着順なし）
const ID = { won: rid(-10, 1), absent: rid(-9, 1), flying: rid(-8, 1) };
fake.reset({
  venue_motor_start_dates: startRows(V, day(-100)),
  races: Object.values(ID).map(race),
  race_entries: [
    ent(ID.won, 1, 11),
    ent(ID.absent, 1, 11),
    ent(ID.flying, 1, 11),
  ],
  race_results: [
    resultOf(ID.won, [1, 2, 3, 4, 5, 6], course([1, 2, 3, 4, 5, 6])),
    resultOf(ID.absent, [2, 3, 4, 5, 6], course([2, 3, 4, 5, 6])),
    resultOf(ID.flying, [2, 3, 4, 5, 6], course([1, 2, 3, 4, 5, 6])),
  ],
});

const [meet] = await getMotorUsageHistory(V, M);
assert.equal(
  meet.sampleCount,
  2,
  `欠場を外し、F は残す: ${JSON.stringify(meet)}`,
);
assert.equal(meet.rate2, 50);
say(
  "✅ 使用履歴: 欠場は分母に数えず、F（進入して着順なし）は2着以内でない走として残す（2走・2連率50%）\n",
);

const waku = await getMotorWakuStats(V, M);
const wakuRuns = waku.rows.reduce((n, r) => n + r.raceCount, 0);
assert.equal(wakuRuns, meet.sampleCount, `進入コース別の走の数 ${wakuRuns}`);
say("✅ 使用履歴の走の数は、同じモーターの進入コース別の走の数と同じ\n");
say("\nALL OK\n");
