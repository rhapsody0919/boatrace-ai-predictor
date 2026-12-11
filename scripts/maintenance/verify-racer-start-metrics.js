// 選手ページ「スタートの速さ」の3指標とトップSTの印が、承認した定義（F・L・欠を除き 0.00 は数える・同タイムは同じ順位・直近30走は欠場を除く・比べる相手は同じコースの全艇の平均）どおりであることを守る
//   - raceStStanding: 順位・トップ・相手との差。F・L・欠・ST の無い艇・1以上の値は順位から外れ、相手にも数えない
//   - summarizeStartMetrics: 欠場を除いた新しい順の30走、母数は順位が付いた走、基準は進入コースごとの全艇の平均の平均
//   - buildRacerRaceHistoryRows の stStanding: 取得した6艇の ST の行から上の規則で作る（レース一覧の stRank とは別）
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  COURSE_BASELINE,
  raceStStanding,
  summarizeStartMetrics,
} from "../../src/pure/racerStartMetrics.js";
import { buildRacerRaceHistoryRows } from "../../src/services/racerRaceHistoryRows.js";

const row = (boat, st, over = {}) => ({
  boat_number: boat,
  start_timing: st,
  is_flying: false,
  finish_mark: String(boat),
  ...over,
});
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≒ ${b}`);

test("ST 0.00 はトップに数え、F・L・欠は順位にも相手にも入れない", () => {
  const rows = [
    row(1, 0),
    row(2, 0.01, { is_flying: true, finish_mark: "F" }),
    row(3, null, { finish_mark: "L" }),
    row(4, null, { finish_mark: "欠" }),
    row(5, 0.1),
    row(6, "0.20"),
  ];
  const me = raceStStanding(rows, 1);
  assert.equal(me.rank, 1);
  assert.equal(me.isTop, true);
  close(me.relSt, (0.1 + 0.2) / 2);
  assert.equal(raceStStanding(rows, 6).rank, 3);
  assert.equal(raceStStanding(rows, 2), null, "F の艇は順位が付かない");
  assert.equal(raceStStanding(rows, 3), null, "L の艇は順位が付かない");
});

test("同タイムは同じ順位で、どちらもトップ", () => {
  const rows = [row(1, 0.1), row(2, 0.1), row(3, 0.12)];
  assert.deepEqual(
    [1, 2, 3].map((b) => raceStStanding(rows, b).rank),
    [1, 1, 3],
  );
  assert.equal(raceStStanding(rows, 2).isTop, true);
});

test("1以上の ST は順位から外し、相手のいないレースは差を出さない", () => {
  assert.equal(raceStStanding([row(1, 1.05), row(2, 0.1)], 1), null);
  assert.deepEqual(raceStStanding([row(1, 0.1)], 1), {
    rank: 1,
    isTop: true,
    relSt: null,
  });
});

const run = (day, course, standing, finishMark = "1") => ({
  raceId: `2026-11-${String(day).padStart(2, "0")}-05-01`,
  entryCourse: course,
  finishMark,
  stStanding: standing,
});

test("直近30走は欠場を除いた新しい順、母数は順位の付いた走", () => {
  // 1日〜30日は順位の付いた走（1〜11日がトップ）、31日は F、32日（いちばん新しい）は欠場
  const runs = [
    ...Array.from({ length: 30 }, (_, i) => {
      const top = i <= 10;
      return run(i + 1, 1, { rank: top ? 1 : 3, isTop: top, relSt: 0.01 });
    }),
    run(31, 2, null, "F"),
    run(32, 1, null, "欠"),
  ];
  const m = summarizeStartMetrics(runs);
  assert.equal(m.runs, 30, "欠場を除いた新しい30走（2〜31日）");
  assert.equal(m.n, 29, "F の走は窓に入るが母数に入らない");
  assert.equal(m.topCount, 10, "1日のトップは窓の外");
});

test("比べる相手は順位の付いた走の進入コースごとの全艇の平均", () => {
  const m = summarizeStartMetrics([
    run(2, 1, { rank: 1, isTop: true, relSt: 0.02 }),
    run(1, 6, { rank: 4, isTop: false, relSt: null }),
  ]);
  assert.equal(m.topRate, 0.5);
  assert.equal(m.rankAvg, 2.5);
  close(m.relAvg, 0.02);
  close(m.base.top, (COURSE_BASELINE[1].top + COURSE_BASELINE[6].top) / 2);
  close(m.base.rank, (COURSE_BASELINE[1].rank + COURSE_BASELINE[6].rank) / 2);
});

test("走の行の stStanding は6艇の ST の行から作る", () => {
  const rid = "2026-11-10-14-11";
  const rows = buildRacerRaceHistoryRows({
    entries: [{ race_id: rid, boat_number: 1 }],
    raceRows: [{ race_id: rid, venue_code: 14, race_grade: "一般" }],
    resultRows: [
      { race_id: rid, rank1: 1, rank2: 3, rank3: 5, rank4: 4, rank5: 2, rank6: 6, race_status: "completed" },
    ],
    exhibitionRows: [],
    conditionRows: [],
    stRows: [0, 0.07, 0.06, 0.09, 0.08, 0.1].map((v, i) => ({
      race_id: rid,
      boat_number: i + 1,
      start_timing: v,
      is_flying: false,
      finish_mark: String([1, 5, 2, 4, 3, 6][i]),
      entry_course: i + 1,
    })),
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].stStanding.isTop, true);
  close(rows[0].stStanding.relSt, 0.08);
});
