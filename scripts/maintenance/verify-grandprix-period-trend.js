#!/usr/bin/env node
/**
 * グランプリの特集の出場18人の期ごとの成績（grandPrixPeriodTrend）が、最後の期の値と前の期との差を列の札の期に限って出し、18人の平均・縦の範囲・人数・名札の位置を正しく出すこと。
 * DB 接続は不要（純関数に作った行を渡す）。
 *
 * 守ること:
 *   - 期は直前に終わった期から古い順。直前の期を取り込む前は外して pending に入れる
 *   - 最後の期に記録が無い人は、前の期の値で埋めない（値も差も null）。差は最後の期とその前の期の両方があるときだけ
 *   - 18人の平均は、その期に記録のある人だけで割る
 *   - 縦の範囲は全員の値を目盛りの刻みで包む
 *   - 高い人・低い人の人数は差のある人だけで、同じ値の人は除く
 *   - 名札は gap より近ければ下へずらし、下にはみ出したら上へ戻す（重ならない）
 */
import assert from "node:assert/strict";
import {
  countUpDown,
  grandPrixPeriodTrend,
  stackLabels,
} from "../../src/pure/grandPrixPeriodTrend.js";
import { periodsEndedBefore } from "../../src/pure/basicInfoStatsPeriodMeet.js";

const AS_OF = "2026-12-15";
const PS = periodsEndedBefore(AS_OF, 5); // 新しい順
const rowsOf = (racer_id, wins) =>
  // wins は古い順の4期（PS[4]〜PS[1]）。null は出走0の期
  wins.map((w, j) => {
    const p = PS[4 - j];
    return {
      racer_id,
      period_year: p.periodYear,
      period_no: p.periodNo,
      calc_from: p.calcFrom,
      calc_to: p.calcTo,
      win_rate: w,
      top2_rate: w == null ? null : w * 7,
      starts: w == null ? 0 : 100,
    };
  });
const RACERS = [
  { toban: 1, name: "A" },
  { toban: 2, name: "B" },
  { toban: 3, name: "C" },
  { toban: 4, name: "D" },
];
const result = {
  latestImported: false,
  rows: [
    ...rowsOf(1, [6.5, 6.8, 7.1, 7.6]),
    ...rowsOf(2, [8.2, 8.0, 7.9, 7.4]),
    ...rowsOf(3, [7.0, 7.2, 7.3, null]), // 最後の期は出走0
    ...rowsOf(4, [5.9, null, 6.4, 6.4]),
  ],
};

const t = grandPrixPeriodTrend(result, RACERS, AS_OF, "winRate");
assert.equal(t.periods.length, 4, "直前の期を取り込む前は4期");
assert.equal(t.periods[0].calcFrom, PS[4].calcFrom, "左が古い");
assert.equal(t.periods.at(-1).calcFrom, PS[1].calcFrom);
assert.deepEqual(t.pending, PS[0], "外した期を pending に");

const [a, b, c, d] = t.racers;
assert.equal(a.last.v, 7.6);
assert.equal(a.last.starts, 100);
assert.equal(a.diff, 0.5);
assert.equal(b.diff, -0.5);
assert.equal(c.last, null, "最後の期に記録が無い人は前の期の値で埋めない");
assert.equal(c.diff, null);
assert.equal(d.diff, 0, "同じ値の差は0");

// 平均はその期に記録のある人だけで割る（2期目は D が出走0なので3人）
assert.ok(Math.abs(t.avg[1] - (6.8 + 8.0 + 7.2) / 3) < 1e-9);
assert.ok(Math.abs(t.avg[3] - (7.6 + 7.4 + 6.4) / 3) < 1e-9);
assert.equal(t.lo, 5);
assert.equal(t.hi, 9);

assert.deepEqual(countUpDown(t.racers), { up: 1, down: 1 }, "差0と差なしは数に入れない");

const t2 = grandPrixPeriodTrend(result, RACERS, AS_OF, "top2Rate");
assert.equal(t2.lo, 40);
assert.equal(t2.hi, 60);

// 取り込んだ後は5期（直前の期の行が無いので全員その期は記録なし）
const t5 = grandPrixPeriodTrend({ ...result, latestImported: true }, RACERS, AS_OF, "winRate");
assert.equal(t5.periods.length, 5);
assert.equal(t5.pending, null);
assert.equal(t5.racers[0].last, null);

// 名札: 近い物は gap だけ下へ、下にはみ出したら上へ戻す
const near = stackLabels(
  [
    { id: 1, y: 10 },
    { id: 2, y: 12 },
    { id: 3, y: 100 },
  ],
  12,
  0,
  200,
);
assert.deepEqual([near.get(1), near.get(2), near.get(3)], [10, 22, 100]);
const low = stackLabels(
  [
    { id: 1, y: 195 },
    { id: 2, y: 196 },
    { id: 3, y: 197 },
  ],
  12,
  0,
  200,
);
assert.deepEqual([low.get(1), low.get(2), low.get(3)], [176, 188, 200]);

console.log("✅ verify-grandprix-period-trend: 18人の期ごとの成績の値・差・平均・名札");
