#!/usr/bin/env node
/**
 * 会場ページの今節のモーターの推移の図を「節ごとの通算」で描くための純関数（meetCumulative・firstPointIndex・spreadOf・axisRangeOf）を固定する。
 * DB 接続は不要（src/pure の純関数を作った走で調べる）。守ること（オーナー決定 2026-12-18「案E」、決まり motor-trend-window.md「公式の累積を節ごとの点で」）:
 *   - meetCumulative: 節の最終日までの通算。通算の走数が下限より少ない節は null。節の日程の外の走も、その日付までの通算には入れる。今節（最終日が今節の前でない節）は呼び手が渡さない
 *   - firstPointIndex: どの機にも点が無い節は飛ばして、点のある最初の節から横軸を始める
 *   - spreadOf: 帯（下から25%〜75%の位置）と平均。値のある機が4機に満たなければ null
 *   - axisRangeOf: 描く値の最小・最大に5pt の余白を足し、10刻みで外へ丸める。0 から始めない
 */
import assert from "node:assert/strict";
import { MEET_MOTOR_MIN_RUNS, axisRangeOf, firstPointIndex, meetCumulative, spreadOf } from "../../src/pure/venueMeetMotors.js";

const runs = (n, a, date) => Array.from({ length: n }, (_, i) => ({ finish: i < a ? 1 : 6, counted: true, date }));
const MIN = MEET_MOTOR_MIN_RUNS;

// 節ごとの通算: 節の最終日までの走だけを数える。下限に届くまでは null
{
  const all = [...runs(10, 5, "2026-07-03"), ...runs(10, 5, "2026-07-20"), ...runs(10, 5, "2026-08-02"), ...runs(10, 0, "2026-08-20")];
  const ends = ["2026-07-10", "2026-07-24", "2026-08-07", "2026-08-21"];
  assert.equal(MIN, 30, "下限は今の図と同じ通算30走");
  assert.deepEqual(meetCumulative(all, ends, "rate1"), [null, null, 50, 37.5], "10・20走の節は描かない。30走からは節の終わりまでの通算（4節目で 15/40）");
  assert.deepEqual(meetCumulative(all, ["2026-08-01"], "rate1"), [null], "最終日より後の走（8/2）は入れない");
  // 節の日程の外（節と節の間の日）の走も、その日付までの通算には入る
  assert.deepEqual(meetCumulative([...runs(30, 15, "2026-07-12")], ["2026-07-10", "2026-07-24"], "rate1"), [null, 50]);
  assert.deepEqual(meetCumulative([], ["2026-07-10"], "rate1"), [null], "走が無ければ null");
}

// 点のある最初の節: 横軸の始まり
{
  assert.equal(firstPointIndex([[null, null, 40, 41], [null, 30, 31, 32]]), 1, "どれか1機でも点のある最初の節");
  assert.equal(firstPointIndex([[null, null], [null, null]]), -1, "点が無ければ -1");
  assert.equal(firstPointIndex([]), -1, "機が無ければ -1");
}

// 帯と平均
{
  assert.equal(spreadOf([10, 20, null]), null, "値のある機が4機に満たなければ帯を描かない");
  const s = spreadOf([10, 20, 30, 40, 50, 60, 70, 80, null]);
  assert.deepEqual(s, { lo: 30, hi: 60, avg: 45 }, "8機: 下から25%は並びの2番目（30）、75%は5番目（60）、平均は全機（null を除く）");
}

// 縦軸の範囲
{
  assert.deepEqual(axisRangeOf([34.2, 41.7]), { lo: 20, hi: 50 }, "最小−5=29.2→30でなく外へ丸めて20、最大+5=46.7→50");
  assert.deepEqual(axisRangeOf([36, 36]), { lo: 30, hi: 50 }, "値が1つでも幅を持たせる");
  assert.deepEqual(axisRangeOf([0, 3]).lo, -10, "0 に近いときは負へ下がる（呼び手が 0 で切る）");
  assert.deepEqual(axisRangeOf([20, 30], { pad: 0 }), { lo: 20, hi: 30 }, "余白 0 で境が丸い値なら動かさない");
}

console.log("✅ verify-venue-meet-cumulative: 節ごとの通算・横軸の始まり・帯と平均・縦軸の範囲は決めたとおり");
