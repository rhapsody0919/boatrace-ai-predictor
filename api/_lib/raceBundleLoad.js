/**
 * レース詳細が開いた時に読む物を、画面と同じサービス関数を同じ引数で呼んで集める（ADR-0122）。
 * 計算は画面のまま。ここは「何を読むか」だけ。src のデータ層を読んでよい api の唯一のファイル（依存の決まり）。
 * 一覧が画面とずれても、束に無い読みは画面が今の道で取るので、値は誤らず遅くなるだけ。
 */
import { getPredictions } from "../../src/services/predictionQueries2.js";
import * as core from "../../src/services/core.js";
import * as meet from "../../src/services/meetQueries.js";
import * as motor from "../../src/services/motorQueries.js";
import * as motor2 from "../../src/services/motorQueries2.js";
import * as motor3 from "../../src/services/motorQueries3.js";
import * as motor6 from "../../src/services/motorQueries6.js";
import * as pred5 from "../../src/services/predictionQueries5.js";
import * as race from "../../src/services/raceQueries.js";
import * as race2 from "../../src/services/raceQueries2.js";
import * as race3 from "../../src/services/raceQueries3.js";
import * as race4 from "../../src/services/raceQueries4.js";
import * as racer from "../../src/services/racerQueries.js";
import * as racer2 from "../../src/services/racerQueries2.js";
import * as racer4 from "../../src/services/racerQueries4.js";
import * as racer5 from "../../src/services/racerQueries5.js";
import * as racer6 from "../../src/services/racerQueries6.js";
import * as racer7 from "../../src/services/racerQueries7.js";
import * as sched from "../../src/services/scheduleQueries.js";
import * as venue from "../../src/services/venueQueries.js";
import * as venue2 from "../../src/services/venueQueries2.js";
import * as venue3 from "../../src/services/venueQueries3.js";
import { getTodayJST } from "../../src/utils/dateUtils.js";
import { midTermStartForRace } from "../../src/pure/winRateMidTerm.js";

export const { setRequestScope } = core;

async function context(raceId) {
  const date = raceId.slice(0, 10);
  const venueCode = Number(raceId.slice(11, 13));
  // 会場の勝率は予想の後に直列で読まれるので、先に並べて始める（同じ取得は要求の控えで1回になる）。
  // 予想は画面の一覧と同じ軽い形（1回で済ませる）
  const [predictions] = await Promise.all([getPredictions(date, { light: true }), core.fetchVenueWinRateMap()]);
  const found = (predictions?.races ?? predictions?.data ?? []).find((r) => r.raceId === raceId);
  if (!found) {
    const error = new Error(`レースが予想に無い: ${raceId}`);
    error.code = predictions?.fetchFailed ? "PREDICTIONS_FAILED" : "RACE_NOT_FOUND";
    throw error;
  }
  const players = (found.players ?? found.unified?.players ?? [])
    .map((p) => ({
      boat_number: p.number ?? p.boat_number,
      player_name: p.name ?? p.player_name,
      grade: p.grade,
      racer_id: Number(p.racerId ?? p.racer_id),
      motor_number: p.motorNumber ?? p.motor_number,
      motor_2rate: p.motor2Rate ?? p.motor_2rate,
      motor_3rate: p.motor3Rate ?? p.motor_3rate,
    }))
    .sort((a, b) => a.boat_number - b.boat_number);
  const ids = players.map((p) => p.racer_id);
  return {
    raceId,
    date,
    venueCode,
    players,
    ids,
    sids: ids.map(String),
    motors: players.map((p) => p.motor_number),
    isToday: date === getTodayJST(),
    // 結果の出たレースは、当日でも画面が結果側の読み（スタート・確定オッズ等）を出す
    isFinished: date < getTodayJST() || Boolean(found.result),
    hasResult: Boolean(found.result),
    midTerm: midTermStartForRace(date, getTodayJST()),
  };
}

// 開いた時に最初に数字が出る所（出走表と基本情報の今の値）が待つ読み。ここだけ先に返せるようにする。
// レースIDだけで引ける物は、予想（選手の番号）を待たずに始める
const firstEarlyCalls = (raceId, date, venueCode) => [
  () => core.fetchVenueWinRateMap(),
  () => sched.getSeriesOfDate(venueCode, date),
  () => race.getRaceEntryOfficialRatesBreakdown(raceId),
  () => race2.getRaceOfficialAvgSt(raceId),
  () => meet.getCurrentMeetFlyingBoats(raceId),
  () => racer.getAllRacersLite(),
];

const firstCalls = (c) => [
  () => getPredictions(c.date, { light: true }),
  () => racer6.getRaceFrontTakingByRacer(c.sids, c.raceId),
  () => racer5.getRookieYearsByRacer(c.sids),
  () => racer5.getRacerBranches(c.sids),
  () => racer4.getRacerPeriodStats(c.ids, c.date),
  () => racer4.getRacerAccidentRecords(c.ids, c.date),
];

const restCalls = (c) => [
  () => pred5.getOuterAlertBoatsDay(c.date),
  () => racer.getAllRacersLite(),
  () => motor6.getRaceMotorMaintenanceBreakdown(c.raceId),
  () => motor3.getRaceMotorBreakdown(c.raceId, c.venueCode),
  () => race.getRaceRacerFormBreakdown(c.raceId),
  () => race.getRaceStPredictabilityBreakdown(c.raceId),
  () => race2.getRaceExhibitionTimeBreakdown(c.raceId),
  () => race3.getRaceTechniqueProfileBreakdown(c.raceId),
  () => race3.getRaceRacerBoatReturnRate(c.raceId),
  () => race2.getRaceRacerStats(c.raceId),
  () => meet.getRaceMeetPrevRuns(c.raceId),
  () => venue2.getVenueDaySummary(c.venueCode, c.date),
  () => motor2.getRaceMotorFreshness(c.raceId, c.venueCode, c.players),
  () => motor.getMotorGenerationStart(c.venueCode, c.date),
  ...c.motors.map((m) => () => motor3.getVenueMotorStats(c.venueCode, m, c.isToday ? null : c.date)),
  () => motor2.fetchPretestByRacer(c.venueCode, c.date),
  // 結果の出たレースは開いた時に走の一覧を読まない（下のタブ。束に入れると本文の大半になる）
  ...(c.hasResult ? [] : c.ids.map((id) => () => racer2.getRacerScopedRaceStats(id))),
  ...c.ids.map((id) => () => racer.getRacerAllPeriodStats(id)),
  () => venue.getCourseWinRateBaseline(c.date, c.venueCode),
  () => venue3.getNigashiBaselineRows(2),
  // 開いた時の形が、当日のレースと、結果の出たレースで違う
  ...(c.isToday
    ? [
        () => race4.getRaceOriginalExhibition(c.raceId),
        () => motor2.getMotorPowerIndexes(c.venueCode, c.motors, 90, c.raceId),
        () => motor.getMotorGenerationStart(c.venueCode, c.raceId),
        ...(c.midTerm ? [() => racer7.getRacersTermStats(c.ids, c.midTerm)] : []),
      ]
    : []),
  ...(c.isFinished
    ? [
        () => race4.getRaceStartTimings(c.raceId),
        () => race3.getRaceFinalOdds(c.raceId),
        () => venue3.getVenueGradeBoatStats(c.venueCode),
      ]
    : []),
];

/** 開いた時の読みを出し切る。個々の失敗は fetch の層で数えるのでここでは止めない */
export async function loadRaceDetail(raceId, part) {
  const run = (calls) => Promise.allSettled(calls.map((call) => call()));
  const early = part === "first" ? firstEarlyCalls(raceId, raceId.slice(0, 10), Number(raceId.slice(11, 13))) : [];
  const running = run(early);
  const c = await context(raceId);
  await Promise.all([running, run(part === "first" ? firstCalls(c) : restCalls(c))]);
}
