#!/usr/bin/env node
/**
 * ミニ出走表の6艇の期ごとの線の並べ方と座標（periodLinesLayout）が、記録の無い期で線を切り、記録の無い艇を外して艇番を返し、縦軸に余白を取り、右端の札を重ねないこと。
 * DB 接続は不要（純関数に作った行を渡す）。
 *
 * 守ること:
 *   - 期別成績が1期も無い艇は lines から外し missing に艇番（黙って消さない）
 *   - 記録の無い期で線を切る（休みの期を挟むと2本）
 *   - 縦軸は上下に目盛り半分の余白。平均ST は小さいほど上
 *   - 右端の札は記録のある最後の期の値で、近い札は gap だけ下へずらす
 *   - 級の太字は、記録のある前の期の級から変わった期だけ（休みを挟んでも前の級と比べる）
 */
import assert from "node:assert/strict";
import {
  periodLinesOf,
  periodLineScale,
  periodLineSegments,
  periodLineEnds,
  gradeChangedAt,
  nudgeOf,
} from "../../src/pure/periodLinesLayout.js";

const DATE = "2026-09-24";
// 2026-09-24 の直前に終わった5期（古い順の calcFrom）: 2023-11・2024-05・2024-11・2025-05・2025-11
const PERIODS = [
  [2024, 2],
  [2025, 1],
  [2025, 2],
  [2026, 1],
  [2026, 2],
];
const rowsOf = (racer_id, values) =>
  values.flatMap((v, k) =>
    v == null
      ? []
      : [
          {
            racer_id,
            period_year: PERIODS[k][0],
            period_no: PERIODS[k][1],
            starts: 60,
            win_rate: v.wr,
            avg_st: v.st,
            grade: v.g,
          },
        ],
  );
const result = {
  latestImported: true,
  rows: [
    ...rowsOf(1001, [
      { wr: 5.1, st: 0.16, g: "B1" },
      null,
      { wr: 5.6, st: 0.15, g: "B1" },
      { wr: 6.2, st: 0.15, g: "A2" },
      { wr: 6.4, st: 0.14, g: "A2" },
    ]),
    ...rowsOf(1002, [
      { wr: 7.0, st: 0.13, g: "A1" },
      { wr: 7.1, st: 0.13, g: "A1" },
      { wr: 6.9, st: 0.14, g: "A1" },
      { wr: 7.2, st: 0.13, g: "A1" },
      { wr: 6.4, st: 0.14, g: "A1" },
    ]),
  ],
};
const players = [
  { number: 1, racerId: 1001 },
  { number: 2, racerId: 1002 },
  { number: 3, racerId: 1003 },
];

const { lines, missing, periods } = periodLinesOf(result, players, DATE);
assert.deepEqual(
  lines.map((l) => l.boat),
  [1, 2],
  "記録のある艇だけが線",
);
assert.deepEqual(missing, [3], "記録の無い艇は艇番を返す");
assert.deepEqual(
  periods.map((p) => p.calcFrom),
  ["2023-11-01", "2024-05-01", "2024-11-01", "2025-05-01", "2025-11-01"],
  "期は古い順",
);

const x = (i) => i * 10;
const { y, ticks } = periodLineScale(lines, "winRate", 0, 100);
assert.deepEqual(ticks, [5, 6, 7, 8], "勝率の目盛りは1刻みで値を含む");
assert.ok(y(5) < 100 && y(8) > 0, "上下に目盛り半分の余白");
assert.ok(y(7.2) < y(5.1), "勝率は大きいほど上");
const st = periodLineScale(lines, "avgSt", 0, 100);
assert.ok(st.y(0.13) < st.y(0.16), "平均ST は小さいほど上");

assert.equal(
  periodLineSegments(lines[0].cols, "winRate", x, y).length,
  2,
  "休みの期で線を切る",
);
assert.equal(
  periodLineSegments(lines[1].cols, "winRate", x, y).length,
  1,
  "記録が続けば1本",
);

// 1号艇と2号艇の最後の値はどちらも 6.4。札は重ねず下へずらす
const ends = periodLineEnds(lines, "winRate", x, y, 13);
assert.equal(ends.length, 2);
assert.deepEqual(
  ends.map((e) => e.v),
  [6.4, 6.4],
  "右端の札は最後の期の値",
);
assert.ok(
  Math.abs(ends[1].yy - ends[0].yy - 13) < 1e-9,
  "同じ値の札は gap だけ下へ",
);
assert.equal(
  ends.find((e) => e.boat === 1).px,
  x(4) + nudgeOf(1),
  "札の引き出しは艇ごとにずらした点から",
);
assert.notEqual(nudgeOf(1), nudgeOf(2), "艇ごとに点を横へずらす");

assert.deepEqual(
  lines[0].cols.map((_, i) => gradeChangedAt(lines[0].cols, i)),
  [false, false, false, true, false],
  "級の太字は前の級から変わった期だけ（休みを挟んでも B1→B1 は変わらない）",
);

console.log(
  "OK: 期ごとの線の並べ方（記録の無い艇・線の切れ目・余白・札・級の変化）",
);
