// race_facts の main の巡回が、特別な節（QC・CC）の組分けを書く窓より広い範囲（前後8日、終わりは翌日まで）で判定することを守る（窓だけだと CC の SG 側が G2 に落ちうる）
//   - judgeRangeOf: 直近の窓・夜の半月の窓・今日の近くで切れる窓
//   - runRaceFactsMainJob が補正の読みに広げた範囲を渡し、窓の外の日を見て決まる補正が窓のレースに当たる
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { judgeRangeOf, runRaceFactsMainJob, JUDGE_MARGIN_DAYS } from "../lib/raceFactsMainJob.js";

const TODAY = "2026-12-03";

test("判定の範囲は窓の前後8日で、終わりは翌日で切る", () => {
  assert.equal(JUDGE_MARGIN_DAYS, 8);
  assert.deepEqual(judgeRangeOf({ from: "2026-12-02", to: "2026-12-04" }, TODAY), { from: "2026-11-24", to: "2026-12-04" });
  assert.deepEqual(judgeRangeOf({ from: "2026-11-16", to: "2026-12-01" }, TODAY), { from: "2026-11-08", to: "2026-12-04" });
  assert.deepEqual(judgeRangeOf({ from: "2026-10-01", to: "2026-10-16" }, TODAY), { from: "2026-09-23", to: "2026-10-24" });
});

// CC の基準の「最終日の12R」（11/29）を見たときだけ、窓（11/27〜28）のレースを SG にする偽の補正の読み
const RACE_ID = "2026-11-27-08-05";
const LAST_DAY = "2026-11-29";
const loadOverrides = (seen) => async (range) => {
  seen.push(range);
  return range.from <= RACE_ID && range.to > LAST_DAY ? { raceIds: [RACE_ID], grades: ["SG"] } : { raceIds: [RACE_ID], grades: ["G2"] };
};
const WINDOW = {
  races: [{ race_id: RACE_ID, race_date: "2026-11-27", venue_code: 8, race_number: 5, start_time: null, race_grade: "SG" }],
  entries: [], results: [], timings: [], exhibitions: [], conditions: [],
  seriesOf: () => null,
};

test("巡回は広げた範囲で補正を読み、窓の外の最終日を見て決まる格を窓のレースに書く", async () => {
  const seen = [];
  const written = [];
  await runRaceFactsMainJob({
    today: "2026-11-28",
    hourJst: 12,
    cursor: null,
    loadOverrides: loadOverrides(seen),
    fetchWindow: async () => WINDOW,
    fetchExistingKeys: async () => ({ race: [], run: [] }),
    writeWindow: async (plan) => {
      written.push(plan);
      return { written: plan.raceRows.length };
    },
    log: () => {},
  });
  assert.deepEqual(seen, [{ from: "2026-11-19", to: "2026-11-29" }], "直近の窓 11/27〜28 の判定は 11/19〜（翌日 11/29 で切る）");
  // 開催中（最終日の前）は基準が見えず、暫定の格のまま
  assert.equal(written[0].raceRows[0].race_grade, "G2");

  const seen2 = [];
  const written2 = [];
  await runRaceFactsMainJob({
    today: "2026-11-30",
    hourJst: 12,
    cursor: null,
    loadOverrides: loadOverrides(seen2),
    fetchWindow: async () => WINDOW,
    fetchExistingKeys: async () => ({ race: [], run: [] }),
    writeWindow: async (plan) => {
      written2.push(plan);
      return { written: plan.raceRows.length };
    },
    log: () => {},
  });
  assert.deepEqual(seen2, [{ from: "2026-11-21", to: "2026-12-01" }]);
  assert.equal(written2[0].raceRows[0].race_grade, "SG", "最終日が判定の範囲に入れば、窓のレースも SG");
});
