// boatrace.jp の過去分のジョブ（段3 beforeinfo・段4 racelist・段2a raceresult）の夜の窓が重ならないことを守る（ADR-0101 の追記 2026-12-09、決定4の1分の目安60）
// - 窓（JST の分、日をまたぐ物を含む）を分の集合にし、どの2つも共有しない
// - どれも 05:00 の races_init より前に終わり、本番の結果の取得（07:00〜00:59）・result-catchup（23:50・00:30）と重なる窓は段3 だけ（承認済みの案B の 22:00 から）
// - 段4 の racelist は 03:00 で切る（05:00 の races_init の元）
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { BEFOREINFO_BACKFILL_POLICY } from "../lib/beforeinfoBackfill/plan.js";
import { RACELIST_BACKFILL_POLICY } from "../lib/racelistBackfill/plan.js";
import { RACERESULT_BACKFILL_POLICY } from "../lib/raceresultBackfill/plan.js";

const WINDOWS = { beforeinfo: BEFOREINFO_BACKFILL_POLICY, racelist: RACELIST_BACKFILL_POLICY, raceresult: RACERESULT_BACKFILL_POLICY };

/** [start, end) の分の集合（start > end は日をまたぐ） */
function minutesOf({ windowStartMin: s, windowEndMin: e }) {
  const out = new Set();
  for (let m = s; m !== e; m = (m + 1) % 1440) out.add(m);
  return out;
}

test("boatrace.jp の過去分の窓はどの2つも重ならない", () => {
  const names = Object.keys(WINDOWS);
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const a = minutesOf(WINDOWS[names[i]]);
      const shared = [...minutesOf(WINDOWS[names[j]])].filter((m) => a.has(m));
      assert.equal(shared.length, 0, `${names[i]} と ${names[j]} の窓が ${shared.length} 分重なる`);
    }
  }
  assert.equal(minutesOf({ windowStartMin: 22 * 60, windowEndMin: 55 }).size, 175, "日をまたぐ窓の数え方");
});

test("どれも 05:00 より前に終わり、racelist は 03:00 で切る", () => {
  for (const [name, p] of Object.entries(WINDOWS)) {
    const m = minutesOf(p);
    for (let x = 5 * 60; x < 22 * 60; x++) assert.ok(!m.has(x), `${name} が JST ${Math.floor(x / 60)}:${String(x % 60).padStart(2, "0")} に取る`);
  }
  assert.ok(RACELIST_BACKFILL_POLICY.windowEndMin <= 3 * 60);
  for (const x of [0, 30, 50, 23 * 60 + 50]) assert.ok(!minutesOf(RACERESULT_BACKFILL_POLICY).has(x), "raceresult は本番の結果・result-catchup と重ねない");
  assert.ok(!minutesOf(RACELIST_BACKFILL_POLICY).has(0) && !minutesOf(RACELIST_BACKFILL_POLICY).has(30), "racelist は result-catchup の 00:30 と重ねない");
});
