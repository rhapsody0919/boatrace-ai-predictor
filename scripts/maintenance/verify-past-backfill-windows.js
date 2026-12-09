// boatrace.jp の過去分のジョブ（段3 beforeinfo・段4 racelist）が同じ時刻に取らないことを守る（ADR-0101 の追記 2026-12-09、決定4の1分の目安60）
// - 各ジョブの窓の関数（段3 は racer_profiles の朝を含む windowPolicyFor と段1の nightWindow、段4 は sameDayWindow）を5分おきに丸2日と
//   racer_profiles の朝の日（12/2・11/9）で呼び、同じ時刻に2つが窓の中にならない
// - 段3 は 22:00〜00:55（00:55 から外）、段4 は 01:00〜03:00。どれも 05:00〜22:00 は取らない（05:00 の races_init より前に終える）
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { nightWindow } from "../lib/boatcast/oritenBackfillPlan.js";
import { windowPolicyFor } from "../lib/beforeinfoBackfill/plan.js";
import { sameDayWindow } from "../lib/racelistBackfill/plan.js";

const JOBS = {
  beforeinfo: (now) => nightWindow(now, windowPolicyFor(now)).inWindow,
  racelist: (now) => sameDayWindow(now).inWindow,
};
const jstMinute = (now) => {
  const j = new Date(now.getTime() + 9 * 3600000);
  return j.getUTCHours() * 60 + j.getUTCMinutes();
};
/** JST の日の00:00から5分おきに2日分 */
const slots = (jstDay) => Array.from({ length: 576 }, (_, i) => new Date(Date.parse(`${jstDay}T00:00:00+09:00`) + i * 300000));

test("同じ時刻に2つのジョブが窓の中にならない（ふつうの日・racer_profiles の朝）", () => {
  for (const day of ["2026-12-09", "2026-12-01", "2026-11-08", "2026-11-15"]) {
    for (const now of slots(day)) {
      const on = Object.entries(JOBS).filter(([, f]) => f(now)).map(([k]) => k);
      assert.ok(on.length <= 1, `${now.toISOString()} に ${on.join("・")} が重なる`);
    }
  }
});

test("段3 は 22:00〜00:55、段4 は 01:00〜03:00、05:00〜22:00 はどれも取らない", () => {
  const minutes = (name, day) => new Set(slots(day).filter((n) => JOBS[name](n)).map(jstMinute));
  for (const day of ["2026-12-09", "2026-12-01"]) {
    const b = minutes("beforeinfo", day);
    const r = minutes("racelist", day);
    for (const m of [22 * 60, 23 * 60 + 55, 0, 50]) assert.ok(b.has(m), `${day} 段3 ${m}`);
    for (const m of [55, 60, 3 * 60, 21 * 60 + 55]) assert.ok(!b.has(m), `${day} 段3 は ${m} に取らない`);
    for (const m of [60, 2 * 60 + 55]) assert.ok(r.has(m), `${day} 段4 ${m}`);
    for (const m of [55, 3 * 60, 23 * 60]) assert.ok(!r.has(m), `${day} 段4 は ${m} に取らない`);
    for (const m of [...b, ...r]) assert.ok(m < 5 * 60 || m >= 22 * 60, `${day} の JST ${m} 分に取る`);
  }
});
