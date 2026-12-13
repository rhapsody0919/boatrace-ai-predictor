// 235 の順位表の関数（verify-racer-st-ranking-sql.js）と選手ページの数え方（raceStStanding）が同じ定義であることを固定する。
// SQL の試験と同じ選手 4001 の窓の3走（11/2・11/4・11/7）と 11/9 のレースを raceStStanding に渡し、SQL の試験が期待する
// トップ2回・順位の合計4・相手との差の合計 −0.02・相手のいた走3 になることを確かめる。外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { raceStStanding } from "../../src/pure/racerStartMetrics.js";

const row = (boat, st, o = {}) => ({
  boat_number: boat,
  start_timing: st,
  is_flying: o.flying ?? false,
  finish_mark: o.mark ?? null,
});

test("235: raceStStanding は SQL の試験と同じ3走で、トップ2・順位の合計4・相手との差の合計 −0.02 を返す", () => {
  // 4001 はどれも1号艇
  const races = [
    // 11/2: 0.00 はトップ。F（着欄が空）と L は入れない。racer_id が NULL の艇（.05）は入る
    [row(1, 0), row(2, 0.12), row(3, 0.05), row(4, 0.01, { flying: true }), row(5, 0.3, { mark: "L" })],
    // 11/4: F（着欄 F）は入れず、.02 の艇に負けて2位
    [row(1, 0.15), row(2, 0.02), row(3, 0.01, { flying: true, mark: "F" })],
    // 11/7: 同タイムは同じ1位
    [row(1, 0.2), row(2, 0.2), row(3, 0.25)],
  ];
  const s = races.map((r) => raceStStanding(r, 1));
  assert.equal(s.filter((x) => x.isTop).length, 2);
  assert.equal(s.reduce((a, x) => a + x.rank, 0), 4);
  assert.ok(Math.abs(s.reduce((a, x) => a + x.relSt, 0) - -0.02) < 1e-9);
  assert.equal(s.filter((x) => x.relSt !== null).length, 3);
});

test("235: raceStStanding は ST 1 以上・着欄 F（is_flying は false）を入れず、残った1艇をトップにし相手との差を出さない", () => {
  const r = [row(1, 1.2), row(2, 0.1, { mark: "F" }), row(3, 0.14)];
  assert.equal(raceStStanding(r, 1), null);
  assert.equal(raceStStanding(r, 2), null);
  assert.deepEqual(raceStStanding(r, 3), { rank: 1, isTop: true, relSt: null });
});
