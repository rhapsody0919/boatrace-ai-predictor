/**
 * 今節の ST の推移（6艇の推移・小さな線・ST の順位）で、出遅れ（L）の走の ST を値として描かず、順位にも入れないことを守る。
 *
 * 対象は `src/services/meetQueries4.js` の `runFieldsOf`（中で runPointOf・stOf を通る）。
 * 出遅れの行は start_timing に 1.99 等の値を持つ（BOA-1052、number-wording.md:108）。値として残すと
 * 図の縦軸が 0〜約2.0 に伸びて他の点が潰れ、同じレースの ST の順位も「L の艇より速い」と数える。
 * L は is_late_start に加え、着欄 finish_mark の L でも判定する（is_late_start が false で ST が残る行がある。
 * slitCourseTally.js の注釈）。
 *
 * 実 Supabase へは接続しない（tier=ci）。
 */
import assert from "node:assert/strict";
import { runFieldsOf } from "../../src/services/meetQueries4.js";

let count = 0;
const check = (name, fn) => {
  fn();
  count += 1;
  console.log(`  ok ${name}`);
};

const RACE = "2026-09-20-01-03";
const VIEW = "2026-09-21-01-01";
const st = (boat, start_timing, extra = {}) => ({
  race_id: RACE,
  boat_number: boat,
  start_timing,
  is_flying: false,
  is_late_start: false,
  finish_mark: null,
  ...extra,
});
const meetStarts = [
  st(1, 0.12),
  st(2, 0.15),
  // 着欄が空で is_late_start だけが立つ行（マイグレーション 077 より前の行の形）
  st(3, 1.99, { is_late_start: true }),
  // is_late_start が false でも着欄が L の行（ST が残る）
  st(4, 0.88, { finish_mark: "L" }),
  st(5, 0.1),
  st(6, 0.2),
];
const meetRows = [1, 2, 3, 4, 5, 6].map((b) => ({
  race_id: RACE,
  boat_number: b,
  racer_id: `r${b}`,
}));
const fields = runFieldsOf(
  {
    meetRows,
    raceId: VIEW,
    resultById: new Map(),
    stageById: new Map(),
    startMaps: {
      startedKeys: new Set(),
      racesWithSt: new Set(),
      markByKey: new Map(),
      flyingKeys: new Set(),
    },
  },
  { pretest: [], meetExhibition: [], meetStarts },
);
const pointOf = (boat) => fields.meetRunsByRacer[`r${boat}`][0];

check("is_late_start の走の ST は null（線に値として描かない）", () => {
  assert.equal(pointOf(3).st, null);
  assert.equal(pointOf(3).stRank, null);
});

check("着欄だけが L の走の ST も null", () => {
  assert.equal(pointOf(4).st, null);
  assert.equal(pointOf(4).stRank, null);
});

check("ST の順位は L の艇を数えない（6艇中4艇で 1〜4）", () => {
  assert.deepEqual(
    [5, 1, 2, 6].map((b) => pointOf(b).stRank),
    [1, 2, 3, 4],
  );
});

check("着欄が空で is_late_start だけが立つ走も、着の札は L（帯に L を出す）", () => {
  assert.equal(pointOf(3).finish, "L");
  assert.equal(pointOf(4).finish, "L");
  assert.equal(pointOf(1).finish, null);
});

check("L でない艇の ST はそのまま", () => {
  assert.equal(pointOf(1).st, 0.12);
  assert.equal(pointOf(6).st, 0.2);
});

console.log(`verify-meet-st-late-start: OK（${count}件）`);
