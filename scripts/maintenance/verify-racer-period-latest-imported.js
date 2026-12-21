#!/usr/bin/env node
/**
 * getRacerPeriodStats（racerQueries4.js）の latestImported が、判定の1行だけでなく行の側に前期があるときだけ true になることを守る。
 *
 * 中継の CDN（api/_lib/sbRelay.js）で racer_period_stats は不変の区分（1時間＋swr）。期の取り込みの直後は、判定（0件は15秒）だけが
 * 先に新しくなり、行は前期の無い古い応答が残りうる。そのとき true にすると、前期の列が空・「直近2年」の優出・優勝の合計が3期分になる。
 * 偽の supabase（verifyData/fakeServiceSupabase.js）の上でサービス層を直に呼ぶ。DB・ネットワーク・fs は使わない。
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
const { clearCache } = await import("../../src/services/core.js");
const { periodsEndedBefore } = await import("../../src/pure/basicInfoStatsPeriodMeet.js");

const RACE_DATE = "2026-12-21";
const periods = periodsEndedBefore(RACE_DATE, 5);
const [latest] = periods;
const row = (racer_id, p) => ({ racer_id, period_year: p.periodYear, period_no: p.periodNo, win_rate: 6 });

const fake = setFakeSupabase(createFakeSupabase({}));
const run = async (rows, latestRows) => {
  clearCache();
  // 判定の問い合わせ（eq period_no・limit 1）と行の問い合わせは同じ表なので、判定の行だけ別に返す
  fake.reset({ racer_period_stats: rows });
  const original = fake.from.bind(fake);
  fake.from = (table) => {
    const q = original(table);
    const eq = q.eq.bind(q);
    q.eq = (col, val) => (col === "period_no" ? Object.assign(eq(col, val), { then: (ok, ng) => Promise.resolve({ data: latestRows, error: null }).then(ok, ng) }) : eq(col, val));
    return q;
  };
  try {
    return await getRacerPeriodStats([4444, 4445], RACE_DATE);
  } finally {
    fake.from = original;
  }
};

const older = periods.slice(1);
const withLatest = [4444, 4445].flatMap((id) => periods.map((p) => row(id, p)));
const withoutLatest = [4444, 4445].flatMap((id) => older.map((p) => row(id, p)));

let out = await run(withLatest, [{ racer_id: 4444 }]);
assert.equal(out.latestImported, true, "判定の行があり、行に前期がある → 取り込み済み");
assert.equal(out.rows.length, 10);
console.log("ok - 判定と行の両方に前期がある → true");

out = await run(withoutLatest, [{ racer_id: 4444 }]);
assert.equal(out.latestImported, false, "判定は新しく行が古い（CDN の古い応答）→ 公開待ちに倒す");
assert.ok(out.rows.every((r) => !(r.period_year === latest.periodYear && r.period_no === latest.periodNo)));
console.log("ok - 判定だけ新しく行に前期が無い → false");

out = await run(withLatest, []);
assert.equal(out.latestImported, false, "判定が0件 → 取り込み前");
console.log("ok - 判定が0件 → false");
