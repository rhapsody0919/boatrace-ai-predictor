#!/usr/bin/env node
/**
 * 選手ページの頭（要約）・題名・生の HTML の head・平均ST（公式）が、期の切り替わりの前後でも同じ「公式が今日使っている期」を指すこと。
 *
 * 2026-12-02 オーナー「頭は公式と同じ今の期」。racer_period_stats の最新の行（11月に届く次の期）を頭に使い、
 * 平均ST（公式）は officialPeriodOf(today) で選んでいたので、同じページで期がずれた（後藤浩 3497: 頭 3.75、公式 5.32）。
 * 1. 1/1・7/1（適用の切り替わり）の前後で、要約の期は officialPeriodOf(today)（getRacerOfficialAvgSt と同じ関数）
 * 2. 5月・11月に次の期の行が届いても、要約・題名は今日使われている期のまま
 * 3. 要約に級・平均ST・集計期間・適用期間を今日の期の行から入れる
 * 4. 今日の期の行が無い・出走0なら null（ほかの期で埋めない）。日付でない today は止める
 * 5. 生の HTML の head（api/_lib/pageHeadRacer.js）の title は、同じ today の人の画面の title と同じ
 */
import assert from "node:assert/strict";
import { buildRacerSummary, periodLabel } from "../../src/pure/racerOfficialPeriodStats.js";
import { officialPeriodOf } from "../../src/pure/basicInfoStatsPeriodMeet.js";
import { racerPageMeta } from "../../src/pure/racerPageHead.js";
import { racerHeadOf, respondRacerHead } from "../../api/_lib/pageHeadRacer.js";

const row = (y, n, winRate, extra = {}) => ({
  period_year: y,
  period_no: n,
  calc_from: n === 1 ? `${y - 1}-05-01` : `${y - 1}-11-01`,
  calc_to: n === 1 ? `${y - 1}-10-31` : `${y}-04-30`,
  grade: "B1",
  win_rate: winRate,
  top2_rate: 30,
  starts: 90,
  finals: 0,
  wins: 0,
  avg_st: 0.17,
  ...extra,
});
// 後藤浩 3497 の形: 2026年後期 5.32（今日使われている）と、11月に届いた 2027年前期 3.75
const ROWS = [
  row(2026, 1, 4.81, { grade: "B1", avg_st: 0.17 }),
  row(2026, 2, 5.32, { grade: "B1", top2_rate: 36.5, starts: 93, avg_st: 0.17, c1_f: 0, c2_f: 0 }),
  row(2027, 1, 3.75, { grade: "B1", top2_rate: 22.9, starts: 96, avg_st: 0.18 }),
];
const DATA = { profile: { name: "後藤 浩", branch: "埼玉" }, grade: "B1" };

let failures = 0;
const check = async (name, fn) => {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name}\n     ${error.message}`);
  }
};

await check("1. 切り替わりの前後で要約の期は officialPeriodOf(today)", () => {
  const cases = [
    ["2026-06-30", "2026年前期"],
    ["2026-07-01", "2026年後期"],
    ["2026-12-31", "2026年後期"],
    ["2027-01-01", "2027年前期"],
  ];
  for (const [today, label] of cases) {
    const p = officialPeriodOf(today);
    assert.equal(periodLabel(p.periodYear, p.periodNo), label, `${today} の officialPeriodOf`);
    assert.equal(buildRacerSummary(ROWS, today)?.label, label, `${today} の要約`);
  }
});

await check("2. 次の期の行が届いても（11月・12月）頭と題名は今日の期", () => {
  for (const today of ["2026-11-15", "2026-12-02"]) {
    const s = buildRacerSummary(ROWS, today);
    assert.equal(s.label, "2026年後期");
    assert.equal(s.winRate, 5.32);
    assert.match(racerPageMeta(DATA, "3497", s).title, /・勝率5\.32・/);
  }
  // 5月に (2026,2) の行が届いても、5〜6月は (2026,1)
  assert.equal(buildRacerSummary(ROWS, "2026-05-20").winRate, 4.81);
});

await check("3. 級・平均ST・集計期間・適用期間は今日の期の行から", () => {
  const s = buildRacerSummary(ROWS, "2026-12-02");
  assert.equal(s.grade, "B1");
  assert.equal(s.avgSt, 0.17);
  assert.equal(s.top2Rate, 36.5);
  assert.equal(s.starts, 93);
  assert.equal(s.fCount, 0);
  assert.equal(s.rangeLabel, "2025/11/01〜2026/04/30");
  assert.equal(s.appliedLabel, "2026/7〜12");
  assert.equal(s.dateModified, "2026-04-30");
  // 優出・優勝の和は全期のまま
  assert.equal(s.sinceLabel, "2026年前期");
});

await check("4. 今日の期の行が無い・出走0なら null、日付でない today は止める", () => {
  assert.equal(buildRacerSummary([row(2027, 1, 3.75)], "2026-12-02"), null);
  assert.equal(buildRacerSummary([row(2026, 2, 0, { starts: 0 }), row(2026, 1, 5)], "2026-12-02"), null);
  assert.throws(() => buildRacerSummary(ROWS, "12/02"), /YYYY-MM-DD/);
});

await check("5. 生の HTML の head の title は同じ today の人の画面と同じ", async () => {
  const today = "2026-12-02";
  const human = racerPageMeta(DATA, "3497", buildRacerSummary(ROWS, today));
  assert.equal(racerHeadOf({ ...DATA, periodRows: ROWS }, "3497", today).title, human.title);
  const res = await respondRacerHead(
    { method: "GET", url: "/api/page-head/v1/racer/3497" },
    { getRacer: async () => ({ ...DATA, periodRows: ROWS }), today: () => today },
  );
  assert.equal(res.status, 200);
  assert.equal(JSON.parse(res.body).title, human.title);
  assert.match(human.title, /勝率5\.32/);
});

if (failures > 0) {
  console.error(`\n${failures} 件の失敗`);
  process.exit(1);
}
console.log("\n✅ 選手ページの頭・題名・head は公式が今日使っている期を指す");
