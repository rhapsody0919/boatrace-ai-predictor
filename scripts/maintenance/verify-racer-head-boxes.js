#!/usr/bin/env node
/**
 * 選手ページの頭の「3つの枠」（今の級の枠・次の期の枠）に出す値が、公式の期の決まりどおりに選ばれ、日本語の期間・適用の月が正しいこと。
 *
 * 2026-12-02 オーナー決定「B（3つの枠）」。次の期を取り違える（12月に翌年後期・6月に翌年前期を探す）、次の期の出走0の行で枠を出す、
 * 集計期間・適用の始まり／終わりの月をずらす、のどれかが画面に出る。
 * 1. 次の期: 今日が後期（7〜12月）なら翌年の前期、前期（1〜6月）なら同じ年の後期。12月・6月・7月・1月の切り替わりを含む
 * 2. 次の期の行が無い・出走0・別の期の行しか無いなら null。日付でない today は止める
 * 3. 枠の値: 級・勝率・2連対率・平均ST・F（コース別 F の和。列が全部 NULL なら null）・走数・呼び名・集計期間（日本語）・適用の始まりの月
 * 4. 今の期: buildRacerSummary に集計期間（日本語）と級の使われる終わりの月。行が無い選手でも期の名前と終わりの月は periodNameOf で出る
 * 5. 集計期間の日本語（同じ年は年を略す）・適用の月（前期は1月〜6月、後期は7月〜12月）
 */
import assert from "node:assert/strict";
import {
  buildRacerSummary,
  nextPeriodSummary,
  periodNameOf,
  periodRangeJa,
  periodSpan,
} from "../../src/pure/racerOfficialPeriodStats.js";

const row = (y, n, extra = {}) => ({
  period_year: y,
  period_no: n,
  calc_from: n === 1 ? `${y - 1}-05-01` : `${y - 1}-11-01`,
  calc_to: n === 1 ? `${y - 1}-10-31` : `${y}-04-30`,
  grade: "B1",
  win_rate: 3.75,
  top2_rate: 22.9,
  avg_st: 0.18,
  starts: 96,
  finals: 0,
  wins: 0,
  ...extra,
});

let failures = 0;
const check = (name, fn) => {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name}\n     ${error.message}`);
  }
};

check("1. 次の期は、後期なら翌年の前期・前期なら同じ年の後期（切り替わりの日の前後）", () => {
  const rows = [row(2026, 1, { win_rate: 1 }), row(2026, 2, { win_rate: 2 }), row(2027, 1, { win_rate: 3 }), row(2027, 2, { win_rate: 4 })];
  const cases = [
    ["2026-06-30", 2026, 2], // 前期の最終日 → 同じ年の後期
    ["2026-07-01", 2027, 1], // 後期の初日 → 翌年の前期
    ["2026-12-31", 2027, 1], // 12月 → 翌年の前期
    ["2027-01-01", 2027, 2], // 前期の初日 → 同じ年の後期
    ["2027-06-15", 2027, 2],
  ];
  for (const [today, y, n] of cases) {
    const next = nextPeriodSummary(rows, today);
    assert.equal(next?.label, `${y}年${n === 1 ? "前期" : "後期"}`, `${today} の次の期`);
    assert.equal(next.winRate, rows.find((r) => r.period_year === y && r.period_no === n).win_rate, `${today} の値`);
  }
});

check("2. 次の期の行が無い・出走0・今日の期や前の期の行しか無いなら null、日付でない today は止める", () => {
  assert.equal(nextPeriodSummary([row(2026, 2)], "2026-12-02"), null, "今日の期の行しか無い");
  assert.equal(nextPeriodSummary([row(2026, 1), row(2026, 2)], "2026-12-02"), null, "前の期だけ");
  assert.equal(nextPeriodSummary([row(2027, 1, { starts: 0 })], "2026-12-02"), null, "出走0");
  assert.equal(nextPeriodSummary([row(2027, 1, { starts: null })], "2026-12-02"), null, "出走が null");
  assert.equal(nextPeriodSummary(undefined, "2026-12-02"), null, "行が無い");
  assert.equal(nextPeriodSummary([row(2027, 2)], "2026-12-02"), null, "2つ先の期は次ではない");
  assert.throws(() => nextPeriodSummary([], "12/02"), /YYYY-MM-DD/);
});

check("3. 次の期の枠の値（後藤浩 3497 の 2027年前期）", () => {
  const next = nextPeriodSummary(
    [row(2027, 1, { c1_f: 1, c3_f: 2, c2_f: null })],
    "2026-12-02",
  );
  assert.equal(next.grade, "B1");
  assert.equal(next.winRate, 3.75);
  assert.equal(next.top2Rate, 22.9);
  assert.equal(next.avgSt, 0.18);
  assert.equal(next.fCount, 3);
  assert.equal(next.starts, 96);
  assert.equal(next.label, "2027年前期");
  assert.equal(next.rangeJa, "2026年5月〜2026年10月");
  assert.equal(next.fromLabel, "2027年1月");
  assert.equal(next.untilLabel, "2027年6月");
  // F の列が全部 NULL なら null（0と書かない）
  assert.equal(nextPeriodSummary([row(2027, 1)], "2026-12-02").fCount, null);
  // 級が無い行は null（枠の見出しに「null」と出さない）
  assert.equal(nextPeriodSummary([row(2027, 1, { grade: null })], "2026-12-02").grade, null);
});

check("4. 今の期: buildRacerSummary の集計期間（日本語）と終わりの月、行が無い選手は periodNameOf", () => {
  const s = buildRacerSummary([row(2026, 2, { starts: 93 })], "2026-12-02");
  assert.equal(s.rangeJa, "2025年11月〜2026年4月");
  assert.equal(s.fromLabel, "2026年7月");
  assert.equal(s.untilLabel, "2026年12月");
  assert.deepEqual(periodNameOf("2026-12-02"), { label: "2026年後期", rangeJa: "2025年11月〜2026年4月", fromLabel: "2026年7月", untilLabel: "2026年12月" });
  assert.deepEqual(periodNameOf("2027-03-01"), { label: "2027年前期", rangeJa: "2026年5月〜2026年10月", fromLabel: "2027年1月", untilLabel: "2027年6月" });
  assert.equal(periodNameOf("12/02"), null);
  assert.equal(periodNameOf(undefined), null);
});

check("5. 集計期間の日本語と適用の月", () => {
  assert.equal(periodRangeJa("2025-11-01", "2026-04-30"), "2025年11月〜2026年4月");
  assert.equal(periodRangeJa("2026-05-01", "2026-10-31"), "2026年5月〜2026年10月");
  assert.equal(periodRangeJa(null, "2026-10-31"), "");
  assert.equal(periodRangeJa("2026-05-01", undefined), "");
  assert.deepEqual(periodSpan(2027, 1), { fromLabel: "2027年1月", untilLabel: "2027年6月" });
  assert.deepEqual(periodSpan(2026, 2), { fromLabel: "2026年7月", untilLabel: "2026年12月" });
});

if (failures > 0) {
  console.error(`\n${failures} 件の失敗`);
  process.exit(1);
}
console.log("\n✅ 頭の3つの枠: 次の期・集計期間・適用の月が公式の決まりどおり");
