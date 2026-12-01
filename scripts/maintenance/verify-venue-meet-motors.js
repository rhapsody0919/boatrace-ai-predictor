#!/usr/bin/env node
/**
 * モーターの3つの率の分母（counted の走だけ）と、会場ページの今節のモーターの上位・下位・月末の通算・表の並びを固定する（BOA-1744）。
 * DB 接続は不要（src/pure の純関数を、作った走の記録で調べる）。
 *
 * 守ること（docs/design/venue-meet-motors/plan.md「数の定義」、オーナー承認 2026-12-01）:
 *   - finishRates: counted でない走（欠場・不成立）は分母に入れない。着の付かない counted の走（失格等）は分母に入れる。0走は null
 *   - pickHighLow: 率ごとに選び直す。走数が下限より少ない機は選ばない。境目と画面で同じ値に見える機はまとめて入れ、
 *     上位と下位の両方に入る機はどちらからも外す。選べる機が10機より少ないときは半分ずつ
 *   - monthlyCumulative: 月末までの通算。通算の走数が下限より少ない月は null
 *   - tableRows: 既定は3つの率のどれかで上位・下位に入った機だけ。並びは2連率の高い順、値の無い機は末尾
 */
import assert from "node:assert/strict";
import { finishRates } from "../../src/pure/motorFinishRates.js";
import {
  MEET_MOTOR_MIN_RUNS,
  hasEnoughMotors,
  monthlyCumulative,
  monthsBetween,
  motorRates,
  pickHighLow,
  tableRows,
} from "../../src/pure/venueMeetMotors.js";

const run = (finish, counted = true, date = "2026-05-10") => ({ finish, counted, date });

// finishRates: 分母は counted の走だけ。着の無い counted の走（失格）は分母に入る
{
  const r = finishRates([run(1), run(2), run(3), run(4), run(null), run(1, false), run(null, false)]);
  assert.equal(r.runs, 5, "counted でない走は分母に入れない");
  assert.equal(r.rate1, 20);
  assert.equal(r.rate2, 40);
  assert.equal(r.rate3, 60);
  assert.deepEqual(finishRates([run(1, false)]), { runs: 0, rate1: null, rate2: null, rate3: null }, "0走は null");
}

// 機ごとの走を作る: 走数 n のうち、着1が a 回・着2が b 回・着3が c 回、残りは着6
const motorRuns = (n, a, b = 0, c = 0, date = "2026-05-10") =>
  Array.from({ length: n }, (_, i) => run(i < a ? 1 : i < a + b ? 2 : i < a + b + c ? 3 : 6, true, date));

// 12機（10・20・…・120）。1着率は機番が大きいほど高い。2連率は逆にする（率ごとに選び直すことの確かめ）
const byMotor = new Map();
for (let i = 1; i <= 12; i += 1) byMotor.set(i * 10, motorRuns(40, i, 13 - i));
byMotor.set(130, motorRuns(MEET_MOTOR_MIN_RUNS - 1, 29)); // 走数が下限未満: 1着率は最も高いが選ばない
byMotor.set(140, []); // 0走: 率は null
const rates = motorRates(byMotor);

{
  const p1 = pickHighLow(rates, "rate1");
  assert.deepEqual(p1.high, [120, 110, 100, 90, 80], "1着率の上位は高い順、走数が下限未満の 130 は入らない");
  assert.deepEqual(p1.low, [10, 20, 30, 40, 50], "1着率の下位は低い順");
  // 2連率は全機 (i + 13 - i)/40 で同じ値 → 上位にも下位にも入るので、どちらにも印を付けない
  assert.deepEqual(pickHighLow(rates, "rate2"), { high: [], low: [] }, "全機が同じ値なら上位・下位を出さない");
  assert.equal(rates.get(140).rate2, null, "0走の機の率は null");
}

// 境目と画面で同じ値（小数1桁）に見える機は、まとめて入れる（印が付いたり付かなかったりしない）
{
  const tie = new Map();
  // 1・2号機 33.3、3〜8号機 16.7（6機が同じ値）、9〜14号機 1.7〜10.0
  for (let m = 1; m <= 14; m += 1) tie.set(m, motorRuns(60, m <= 2 ? 20 : m <= 8 ? 10 : m - 8));
  const p = pickHighLow(motorRates(tie), "rate1");
  assert.deepEqual(p.high, [1, 2, 3, 4, 5, 6, 7, 8], "5番目と同じ 16.7 の機は全部上位（5機より多くなる）");
  assert.deepEqual(p.low, [9, 10, 11, 12, 13], "下位は値の低い5機");
  // 上位の境目の同じ値が下位にも届くと、その機はどちらからも外す
  const over = new Map([...tie].filter(([m]) => m <= 12));
  const q = pickHighLow(motorRates(over), "rate1");
  assert.deepEqual(q, { high: [1, 2], low: [9, 10, 11, 12] }, "上位と下位の両方に入る 16.7 の6機は印を付けない");
}

// 選べる機が少ないとき: 上位と下位を重ねない
{
  const few = motorRates(new Map([[1, motorRuns(40, 1)], [2, motorRuns(40, 2)], [3, motorRuns(40, 3)]]));
  const p = pickHighLow(few, "rate1");
  assert.deepEqual(p, { high: [3], low: [1] }, "3機なら1機ずつ");
  assert.equal(hasEnoughMotors(few), false, "10機に足りない節は出さない");
  assert.equal(hasEnoughMotors(rates), true);
}

// 月末の通算: 通算の走数が下限に届くまでは null
{
  const runs = [...motorRuns(20, 10, 0, 0, "2026-04-20"), ...motorRuns(20, 0, 0, 0, "2026-05-15"), ...motorRuns(10, 10, 0, 0, "2026-07-02")];
  const months = monthsBetween("2026-04", "2026-07");
  assert.deepEqual(months, ["2026-04", "2026-05", "2026-06", "2026-07"]);
  assert.deepEqual(monthlyCumulative(runs, months, "rate1"), [null, 25, 25, 40], "4月は20走で描かない、5月以降は月末までの通算");
  assert.deepEqual(monthsBetween("2025-12", "2026-01"), ["2025-12", "2026-01"], "年をまたぐ");
  assert.deepEqual(monthsBetween("2026-05", "2026-04"), [], "起点が後なら空");
}

// 表: 既定は3つの率のどれかの上位・下位だけ。並びは2連率の高い順、値の無い機は末尾
{
  const rows = tableRows(rates);
  const motors = rows.map((r) => r.motor);
  assert.ok(!motors.includes(60) && !motors.includes(70), "どの率でも中位の機は既定の表に出ない");
  assert.ok(!motors.includes(130) && !motors.includes(140), "走数が下限未満の機は印が付かず出ない");
  assert.equal(rows.find((r) => r.motor === 120).marks.rate1, "high");
  assert.equal(rows.find((r) => r.motor === 10).marks.rate1, "low");
  const all = tableRows(rates, { all: true });
  assert.equal(all.length, 14, "all は全機");
  assert.equal(all.at(-1).motor, 140, "2連率の無い機は末尾");
  for (let i = 1; i < all.length - 1; i += 1) {
    assert.ok((all[i - 1].rate2 ?? -1) >= (all[i].rate2 ?? -1), "2連率の高い順");
  }
}

console.log("✅ verify-venue-meet-motors: 率の分母・上位下位・月末の通算・表の並びは設計どおり");
