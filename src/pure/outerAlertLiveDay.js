/**
 * 5・6号艇アラートの一覧に足す、展示後の判定（純粋関数）。朝の判定は変えず、艇ごとの印と、展示後だけに付く艇を返す。
 */
import { liveAlertOn } from "./outerAlertLiveView.js";

const BOATS = [5, 6];

/** `${race_id}:${boat}` */
export const alertKey = (raceId, boat) => `${raceId}:${boat}`;

/**
 * @param {object[]} predictions 朝の行（race_id, racer_ids, p_top3_rookie, alert5_band, alert6_band）
 * @param {object[]} liveRows 展示後の行（race_id, racer_ids, p_top3）
 * @returns {{on: Map<string, boolean>, liveOnly: {race_id: string, boat: number}[]}}
 */
export function liveDayOf(predictions, liveRows) {
  const byRace = new Map(liveRows.map((r) => [r.race_id, r]));
  const on = new Map();
  const liveOnly = [];
  for (const morning of predictions) {
    for (const boat of BOATS) {
      const live = liveAlertOn(morning, byRace.get(morning.race_id), boat);
      if (live === null) continue;
      on.set(alertKey(morning.race_id, boat), live);
      if (live && morning[`alert${boat}_band`] == null) liveOnly.push({ race_id: morning.race_id, boat });
    }
  }
  return { on, liveOnly };
}

/**
 * 展示後だけの艇を一覧の項目にする（締切の早い順、中止と欠場は外す）。過去の実績は朝の判定の物なので付けない
 */
export function liveOnlyItems(liveOnly, races, absentRaceIds) {
  return liveOnly
    .flatMap((a) => {
      const race = races.get(a.race_id);
      if (!race || race.cancelled || absentRaceIds.has(a.race_id)) return [];
      const start = String(race.start_time ?? "").slice(0, 5) || null;
      return [{ ...a, venue_code: race.venue_code, race_number: race.race_number, start_time: start, past: null }];
    })
    .sort((a, b) => String(a.start_time ?? "99:99").localeCompare(String(b.start_time ?? "99:99")) || a.race_id.localeCompare(b.race_id));
}
