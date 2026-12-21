// 選手の走ごとの行の winnerCourse（1着の艇の実進入コース。展開の材料カードの「外の艇のまくり系の1着」用）が、1着の艇の actual_course_N を読み、欠けた走は null になることを守る
import assert from "node:assert/strict";
import { buildRacerScopedRaceRows } from "../../src/services/racerScopedRaceRows.js";

const RACE_ID = "2026-12-01-04-01";
const base = (resultExtra, boat = 2) => ({
  entries: [{ race_id: RACE_ID, boat_number: boat, racer_id: 1 }],
  raceRows: [{ race_id: RACE_ID, race_date: "2026-12-01", venue_code: "04", race_grade: "一般" }],
  resultRows: [
    {
      race_id: RACE_ID,
      rank1: 4,
      rank2: 2,
      rank3: 1,
      race_status: "normal",
      actual_course_1: 1,
      actual_course_2: 2,
      actual_course_3: 3,
      actual_course_4: 4,
      actual_course_5: 5,
      actual_course_6: 6,
      winning_technique: "まくり",
      ...resultExtra,
    },
  ],
  startTimingRows: [],
  exhibitionRows: [],
  conditionRows: [],
});
const one = (input) => buildRacerScopedRaceRows(input)[0];

// 本人は2号艇で2コース、1着は4号艇（前付けで3コースに入っていた）
const moved = one(base({ actual_course_4: 3, actual_course_3: 4 }));
assert.equal(moved.actualCourse, 2);
assert.equal(moved.winnerCourse, 3, "1着の艇（4号艇）の実進入コースを読む（艇番の4ではない）");

// 本人が1着のとき、自分のコース
const self = one(base({ rank1: 2 }));
assert.equal(self.winnerCourse, 2);

// 1着の艇の実進入コースが欠けた走は null（外でないと数えない。数える側が分母から外す）
assert.equal(one(base({ actual_course_4: null })).winnerCourse, null);
