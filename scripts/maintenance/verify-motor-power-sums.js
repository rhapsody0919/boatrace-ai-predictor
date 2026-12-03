#!/usr/bin/env node
/**
 * 機力指数のまとめ読み（getMotorPowerIndexes、RPC get_motor_power_sums 1本）が、機ごとの今の読み（getMotorPowerIndex）と同じ値を返し、RPC が無い間は今の読みに落ちることを守る。
 *
 * 守るもの（docs/design/motor-power-index-rpc/db-draft.md §2・§6）:
 * - RPC の和から出した指数・率・形が、機ごとの今の読みと同じ（浮動小数は 1e-9 の幅）。機の並び・重なり・null の機
 * - RPC の引数: 機は null と重なりを除いた昇順、null の p_before_race_id は鍵ごと外す、期間の始めは使用開始日で切り詰めた日
 * - 同じ引数の2回の呼び出し（出走表と新しいモーターの列）は RPC 1本にまとまる
 * - RPC が無い（PGRST202）ときは今の読みに落ちて同じ値。他の失敗は投げる。使用開始日が不明なら RPC を呼ばず generation_unknown
 * 偽の RPC は db-draft の SQL と同じ条件を JS で書いた物（SQL 自体の確かめはマイグレーションの PR の PGlite の verify）。
 */
import assert from "node:assert/strict";
import {
  createFakeSupabase,
  installLocalStorage,
  registerFakeServiceSupabase,
  setFakeSupabase,
} from "./verifyData/fakeServiceSupabase.js";
import { BEFORE, mainTables } from "./verifyData/motor-power-shared.js";

registerFakeServiceSupabase();
installLocalStorage();

const tables = mainTables([{ venue_code: 3, start_date: "2026-09-01" }]);
// 2機目（12）を数える走を足す。艇5が2着
tables.race_entries.push({ race_id: "2026-10-12-03-03", boat_number: 5, global_2rate: 35.5, motor_number: 12 });
tables.race_results = tables.race_results.map((r) =>
  r.race_id === "2026-10-10-03-02" ? { ...r, rank2: 5 } : r,
);

// db-draft §2 の SQL と同じ条件（会場・期間・このレースより前・結果の行がある・2連率がある）
function fakePowerSums(args) {
  const { p_venue_code, p_motor_numbers, p_since, p_before_race_id } = args;
  const races = new Set(
    tables.races
      .filter(
        (r) =>
          r.venue_code === p_venue_code &&
          r.race_date >= p_since &&
          (p_before_race_id === undefined ||
            (r.race_date <= p_before_race_id.slice(0, 10) && r.race_id < p_before_race_id)),
      )
      .map((r) => r.race_id),
  );
  const results = new Map(tables.race_results.map((r) => [r.race_id, r]));
  const byMotor = new Map();
  for (const e of tables.race_entries) {
    const rr = results.get(e.race_id);
    if (!races.has(e.race_id) || !rr || e.global_2rate === null) continue;
    if (!p_motor_numbers.includes(e.motor_number)) continue;
    const top2 = rr.rank1 === e.boat_number || rr.rank2 === e.boat_number;
    const top3 = top2 || rr.rank3 === e.boat_number;
    const s = byMotor.get(e.motor_number) ?? { motor_number: e.motor_number, sample_count: 0, hits2: 0, hits3: 0, baseline_sum: 0 };
    s.sample_count += 1;
    s.hits2 += top2 ? 1 : 0;
    s.hits3 += top3 ? 1 : 0;
    s.baseline_sum += e.global_2rate;
    byMotor.set(e.motor_number, s);
  }
  return [...byMotor.values()].sort((a, b) => a.motor_number - b.motor_number);
}

const rpcs = { get_motor_power_sums: fakePowerSums };
const fake = setFakeSupabase(createFakeSupabase(tables, { rpcs }));
const { clearCache } = await import("../../src/services/core.js");
const { getMotorPowerIndex, getMotorPowerIndexes } = await import("../../src/services/motorQueries2.js");

const close = (a, b) =>
  Object.keys(b).every((k) =>
    typeof b[k] === "number" && typeof a[k] === "number" ? Math.abs(a[k] - b[k]) < 1e-9 : a[k] === b[k],
  ) && Object.keys(a).length === Object.keys(b).length;
let checked = 0;
const sameAsOld = async (label, motors, days, before) => {
  clearCache();
  const batch = await getMotorPowerIndexes(3, motors, days, before);
  clearCache();
  const old = await Promise.all(
    motors.map((m) => (m === null ? null : getMotorPowerIndex(3, m, days, before))),
  );
  motors.forEach((m, i) => {
    checked += 1;
    if (m === null) {
      assert.equal(batch[i].motor_number, null, `${label}: null の機は空の行`);
      assert.equal(batch[i].sample_count, 0, `${label}: null の機は0走`);
      return;
    }
    assert.ok(close(batch[i], old[i]), `${label}: 機${m} が今の読みと違う\n  まとめ ${JSON.stringify(batch[i])}\n  今 ${JSON.stringify(old[i])}`);
  });
  return batch;
};

// 1. 値と形が今の読みと同じ（このレースより前・90日／30日・前が無い・日付だけの前）
{
  const batch = await sameAsOld("直前まで90日", [11, 12, 99], 90, BEFORE);
  assert.ok(batch[0].sample_count > 0 && batch[1].sample_count > 0, "数える走がある");
  assert.equal(batch[2].sample_count, 0, "走の無い機は0走");
}
await sameAsOld("直前まで30日", [12, 11], 30, BEFORE);
await sameAsOld("前の指定なし", [11, 12], 90, null);
await sameAsOld("日付だけの前（節の初日）", [11, 12], 90, "2026-10-13");
await sameAsOld("null と重なり", [12, null, 11, 12], 90, BEFORE);

// 2. RPC の引数
clearCache();
fake.rpcCalls.length = 0;
await getMotorPowerIndexes(3, [12, null, 11, 12], null, null); // 世代全体（期間の始め＝使用開始日）
assert.equal(fake.rpcCalls.length, 1, "RPC は1本");
assert.deepStrictEqual(
  fake.rpcCalls[0].args,
  { p_venue_code: 3, p_motor_numbers: [11, 12], p_since: "2026-09-01" },
  "機は昇順・重なりと null を除く。null の p_before_race_id は鍵ごと外す。世代全体の始めは使用開始日",
);
clearCache();
fake.rpcCalls.length = 0;
await getMotorPowerIndexes(3, [11], 30, BEFORE);
assert.deepStrictEqual(fake.rpcCalls[0].args, {
  p_venue_code: 3,
  p_motor_numbers: [11],
  p_since: "2026-09-20",
  p_before_race_id: BEFORE,
});
checked += 2;

// 3. 同じ引数の2回は1本にまとまる
clearCache();
fake.rpcCalls.length = 0;
await Promise.all([
  getMotorPowerIndexes(3, [11, 12], 90, BEFORE),
  getMotorPowerIndexes(3, [12, 11], 90, BEFORE),
]);
assert.equal(fake.rpcCalls.length, 1, "出走表と新しいモーターの列の同じ引数は1本");
checked += 1;

// 4. RPC が無い間は今の読みに落ちる・他の失敗は投げる
delete rpcs.get_motor_power_sums;
await sameAsOld("RPC が無い", [11, 12], 90, BEFORE);
rpcs.get_motor_power_sums = () => {
  throw Object.assign(new Error("fake failure"), { code: "57014" });
};
clearCache();
await assert.rejects(getMotorPowerIndexes(3, [11], 90, BEFORE), /fake failure/, "RPC の他の失敗は投げる");
checked += 1;
rpcs.get_motor_power_sums = fakePowerSums;

// 5. 使用開始日が不明なら RPC を呼ばず generation_unknown
fake.reset({ ...tables, venue_motor_start_dates: [] });
clearCache();
fake.rpcCalls.length = 0;
const unknown = await getMotorPowerIndexes(3, [11], 90, BEFORE);
assert.equal(unknown[0].generation_unknown, true);
assert.equal(fake.rpcCalls.length, 0);
checked += 2;

console.log(`✅ verify-motor-power-sums: ${checked} 件（まとめ読みと今の読みが同じ・引数・1本にまとまる・RPC が無い時の落ち先・世代不明）`);
