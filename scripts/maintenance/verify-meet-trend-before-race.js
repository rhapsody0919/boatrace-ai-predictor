#!/usr/bin/env node
/**
 * 今節タブの選んだ艇の ST「通常の平均」に、表示中のレースより後の走を入れないこと（buildSelectedModel、definition-unify E-23・windows-inventory §8.2）。
 *
 * 過去のレースを開いたとき、そのレースの後に走った記録が通常の平均に混ざると、そのレースの時点で分からない値を出すことになる。
 */
import assert from "node:assert/strict";
import { buildSelectedModel } from "../../src/pure/meetTrendRows.js";

// 走の行（getRacerScopedRaceStats の形の、この検査に要る列だけ）。共通の rec は製品の dateUtils を読むので使わない
const rec = ({ raceId, boatNumber, startTiming }) => ({
  raceId,
  date: raceId.slice(0, 10),
  venueCode: Number(raceId.slice(11, 13)),
  boatNumber,
  raceGrade: "ippan",
  rank1: 1,
  rank2: 2,
  rank3: 3,
  rank4: 4,
  rank5: 5,
  rank6: 6,
  startTiming,
  actualCourse: null,
});

const raceId = "2026-09-20-01-05";
const records = [
  rec({ raceId: "2026-09-01-02-01", boatNumber: 1, startTiming: 0.15 }), // 前（通常の母数）
  rec({ raceId: "2026-09-02-02-01", boatNumber: 1, startTiming: 0.15 }), // 前（通常の母数）
  rec({ raceId: "2026-09-19-01-01", boatNumber: 1, startTiming: 0.13 }), // 今節
  rec({ raceId: "2026-10-05-03-01", boatNumber: 1, startTiming: 0.25 }), // このレースより後（入れない）
  rec({ raceId: "2026-10-06-03-01", boatNumber: 1, startTiming: 0.25 }), // このレースより後（入れない）
];

const model = buildSelectedModel({
  board: {},
  records,
  raceId,
  venueCode: 1,
  selectedPlayer: { racerId: 1 },
  pretestOf: () => null,
});

assert.equal(model.st.baseN, 2, "通常の母数はレースより前の2走だけ");
assert.equal(model.st.baseAvg, 0.15, "後の走（0.25）を混ぜると 0.2 になる");
assert.equal(model.st.meetAvg, 0.13);
assert.equal(model.st.diff, -0.02);

console.log("verify-meet-trend-before-race: OK");
