/**
 * 当日の races の今の締切と中止を、朝の一覧（morning_digest_*）に当てる形（withLiveRaces の live）にそろえる。
 * 中止の判定は呼び手が渡す（src/utils/raceCancellation.js の isRaceCancelled。確定だけで、中止の疑いは残す。pure から utils は読めない）。
 */
import { getRaceId, parseRaceId } from "./raceId.js";

/**
 * @param {Array<{race_id: string, start_time: string|null, cancelled: boolean}>} rows
 * @returns {{raceIds: Set<string>, startTimes: Map<string, string>, cancelledRaceIds: Set<string>}}
 */
export function liveRacesOf(rows) {
  return {
    raceIds: new Set(rows.map((r) => r.race_id)),
    startTimes: new Map(rows.filter((r) => r.start_time).map((r) => [r.race_id, r.start_time])),
    cancelledRaceIds: new Set(rows.filter((r) => r.cancelled).map((r) => r.race_id)),
  };
}

/**
 * getRaces()（/api/races/today）の会場ごとの行から作る
 * @param {Array<{races?: object[]}>} venues
 * @param {(race: object) => boolean} isCancelled
 */
export function liveRacesOfVenues(venues, isCancelled) {
  const races = venues.flatMap((venue) => venue.races ?? []);
  return liveRacesOf(races.map((race) => ({
    race_id: getRaceId({ rawData: race }),
    start_time: race.startTime ?? null,
    cancelled: isCancelled(race),
  })));
}

/**
 * 紹介の行（選手の節のカード・注目レース）の締切を今の値にする。人の /today とボット向け /today が同じ関数を使う。
 * 締切だけを替え、中止のレースも行は残す（並び・件数は朝のまま。人の画面は結果の行に「中止」と出す）
 * @param {{race_id: string, start_time: string|null}} row
 * @param {Map<string, string>} startTimes 今の races の締切（無いレースは朝の値）
 */
export const withLiveStartTime = (row, startTimes) => ({ ...row, start_time: startTimes.get(row.race_id) ?? row.start_time });

/**
 * /today の頭の「〜会場 〜レース」。中止が確定したレースを除いた今の数（全レース中止の会場も除く）
 * @param {ReturnType<typeof liveRacesOf>} live
 * @returns {{venue_count: number, race_count: number}} morning_digest_days の同じ名の列に重ねる形
 */
export function liveDayCounts({ raceIds, cancelledRaceIds }) {
  const held = [...raceIds].filter((id) => !cancelledRaceIds.has(id));
  return { venue_count: new Set(held.map((id) => parseRaceId(id)?.venueCode)).size, race_count: held.length };
}
