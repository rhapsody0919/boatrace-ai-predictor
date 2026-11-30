#!/usr/bin/env node
/**
 * モーターの使用履歴（getMotorUsageHistory）が90日で切らず、入れ替え（使用開始日）から前のレースまで全部の節を返すことを守る。
 *
 * オーナー 2026-11-29（docs/design/definition-unify/windows-inventory.md §9 Q1）: 自社のモーターの集計は入れ替えから全部を数える。
 * 入れ替え前の同じ番号の別モーターの走は出さない（BOA-329）。偽の supabase の上でサービス層を呼ぶ。DB・通信なし。
 */
import assert from "node:assert/strict";
import {
  createFakeSupabase,
  installLocalStorage,
  registerFakeServiceSupabase,
  setFakeSupabase,
} from "./verifyData/fakeServiceSupabase.js";
import { M, V, ent, race, resultOf, startRows } from "./verifyData/motorWorldRows.js";

registerFakeServiceSupabase();
const fake = setFakeSupabase(createFakeSupabase({}, { scramble: true, project: true }));
installLocalStorage();
console.log = console.error = console.warn = () => {};
const say = process.stdout.write.bind(process.stdout);

const { getTodayJST } = await import("../../src/utils/dateUtils.js");
const { getMotorUsageHistory } = await import("../../src/services/motorQueries2.js");

const T = getTodayJST();
const day = (n) => new Date(new Date(`${T}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
const rid = (n, no, venue = V) => `${day(n)}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`;
const V2 = 16; // 使用開始日の行が無い会場（キャッシュの鍵も V と分かれる）

// 使用開始日は200日前。選手11は150日前（90日より前・入れ替えの後）、選手12は60日前、選手10は入れ替え前の別モーター
const ID = { pre: rid(-210, 1), old1: rid(-150, 1), old2: rid(-149, 2), recent: rid(-60, 1), v2: rid(-30, 1, V2) };
const world = (starts) => ({
  venue_motor_start_dates: starts,
  races: Object.values(ID).map(race),
  race_entries: [
    ent(ID.pre, 1, 10),
    ent(ID.old1, 1, 11),
    ent(ID.old2, 2, 11),
    ent(ID.recent, 3, 12),
    ent(ID.v2, 1, 14),
  ],
  race_results: [
    resultOf(ID.pre, [1, 2, 3, 4, 5, 6]),
    resultOf(ID.old1, [1, 2, 3, 4, 5, 6]), // 艇1が1着
    resultOf(ID.old2, [1, 3, 4, 5, 6, 2]), // 艇2が6着
    resultOf(ID.recent, [3, 1, 2, 4, 5, 6]), // 艇3が1着
    resultOf(ID.v2, [1, 2, 3, 4, 5, 6]),
  ],
});
// 呼ぶごとに会場か beforeRaceId が違うので、サービス層のキャッシュの鍵はぶつからない
const usage = async (starts, beforeRaceId = null, venue = V) => {
  fake.reset(world(starts));
  return getMotorUsageHistory(venue, M, beforeRaceId);
};
const G = startRows(V, day(-200), day(-400));

// 1. 90日より前でも、入れ替えの後の節を返す（新しい節から）。入れ替え前の選手10は出さない
{
  const got = await usage(G);
  assert.deepEqual(got.map((m) => m.racerId), [12, 11], `節の選手: ${JSON.stringify(got.map((m) => m.racerId))}`);
  const [, m11] = got;
  assert.equal(m11.firstDate, day(-150));
  assert.equal(m11.lastDate, day(-149));
  assert.equal(m11.sampleCount, 2);
  assert.equal(m11.rate2, 50);
}

// 2. beforeRaceId（過去のレース）でも、そのレースより前の入れ替え後の節を全部返す
{
  const got = await usage(G, ID.recent);
  assert.deepEqual(got.map((m) => m.racerId), [11], JSON.stringify(got));
}

// 3. 使用開始日が分からない会場は空（前のまま。その会場に走があっても出さない）
{
  const got = await usage(G, null, V2);
  assert.deepEqual(got, []);
}

say("OK: モーターの使用履歴は、入れ替えから前のレースまで全部の節を返す\n");
