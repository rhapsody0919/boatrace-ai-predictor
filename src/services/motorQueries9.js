// 会場ページの「今節のモーター」（BOA-1744、docs/design/venue-meet-motors/plan.md）の取得。
// 今節に使われる機の、世代の初めから前節まで（今節の初日より前）の走を集め、率と月末の通算に畳んで返す。
// 生の走は約1.3万行（未検証の見積もり）になり withCache の 500KB を超えうるので、畳んだ結果だけを包む
import { supabase } from "./supabaseClient";
import { fetchAllByIn, requireRows, withCache } from "./core.js";
import { findBoatColumnIndex, getRacesForVenueSince, readRacesForVenueSince } from "./motorQueries.js";
import { fetchVenueMotorList, getVenueMotorList } from "./motorQueries4.js";
import { motorGenerationStartAsOf } from "../utils/motorGeneration";
import { isUsableRaceResult } from "../utils/raceResultUsable.js";
import { RATE_KEYS, meetCumulative, monthlyCumulative, monthsBetween, motorRates } from "../pure/venueMeetMotors.js";

const pad2 = (n) => String(n).padStart(2, "0");
const RESULT_COLS = [1, 2, 3, 4, 5, 6].flatMap((i) => [`rank${i}`, `actual_course_${i}`]).join(", ");

// 今節の会場の出走表（級と今日の出番）。節は最長7日×72行なので1000行に届かない
async function fetchMeetEntries(venueCode, meetStart, today) {
  const { data } = await supabase
    .from("race_entries")
    .select("race_id, boat_number, motor_number, racer_id, grade")
    .like("race_id", `____-__-__-${pad2(venueCode)}-%`)
    .gte("race_id", meetStart)
    .lte("race_id", `${today}-99`)
    .order("race_id")
    .range(0, 999);
  return requireRows(data, "race_entries");
}

// まだ走っていない選手の級（racer_profiles は "A1級" の形）
async function fetchProfileGrades(racerIds) {
  if (racerIds.length === 0) return new Map();
  const { data } = await supabase.from("racer_profiles").select("racer_id, grade_at_scrape").in("racer_id", racerIds);
  return new Map(requireRows(data, "racer_profiles").map((p) => [p.racer_id, p.grade_at_scrape?.replace("級", "") ?? null]));
}

// 世代の初めから前節までに終わった節の最終日（race_series の end_date、昇順）。推移の図の点は各節の終わりの通算（オーナー決定 2026-12-18「案E」）。
// 今節（初日が meetStart）と、それより後の節は入れない
async function fetchMeetEnds(venueCode, since, meetStart) {
  const { data } = await supabase
    .from("race_series")
    .select("end_date")
    .eq("venue_code", venueCode)
    .gte("end_date", since)
    .lt("end_date", meetStart)
    .order("end_date");
  return [...new Set(requireRows(data, "race_series").map((r) => r.end_date))];
}

// 1走の分母（設計「1走の数え方」、motorFinishRates.js の counted の約束）: 結果の出たレースで、進入コースがある走
function toRun(entry, result) {
  return {
    date: entry.race_id.slice(0, 10),
    finish: findBoatColumnIndex(result, "rank", entry.boat_number),
    counted: isUsableRaceResult(result) && result[`actual_course_${entry.boat_number}`] != null,
  };
}

async function collectRuns(venueCode, since, meetStart, motors, racesSince) {
  const races = await racesSince(venueCode, since, `${meetStart}-${pad2(venueCode)}-00`);
  const ids = races.map((r) => r.race_id);
  const [entries, results] = await Promise.all([
    fetchAllByIn("race_entries", "race_id, boat_number, motor_number", "race_id", ids, { strict: true }),
    fetchAllByIn("race_results", `race_id, race_status, ${RESULT_COLS}`, "race_id", ids, { strict: true }),
  ]);
  const resultById = new Map(results.map((r) => [r.race_id, r]));
  const runsByMotor = new Map(motors.map((m) => [m, []]));
  for (const e of entries) runsByMotor.get(e.motor_number)?.push(toRun(e, resultById.get(e.race_id)));
  return { races, runsByMotor };
}

const UNCACHED_READS = { motorList: fetchVenueMotorList, racesSince: readRacesForVenueSince };

/** 今節のモーターの取得の本体（控えを持たない。失敗は throw）。reads は下の読みの差し替え（旧い入口は控えつきを渡す） */
export async function fetchVenueMeetMotors(venueCode, meetStart, today, reads = UNCACHED_READS) {
  const list = await reads.motorList(venueCode);
  if (list.state !== "ok") throw new Error("会場のモーター一覧の取得に失敗");
  const users = list.rows.filter((r) => r.racerId != null);
  const { data: starts } = await supabase
    .from("venue_motor_start_dates")
    .select("start_date")
    .eq("venue_code", venueCode);
  const generation = motorGenerationStartAsOf(requireRows(starts, "venue_motor_start_dates"), meetStart);
  if (generation === null) return { state: "noGeneration" };

  const motors = users.map((u) => u.motorNumber);
  const [{ races, runsByMotor }, meetEntries] = await Promise.all([
    collectRuns(venueCode, generation, meetStart, motors, reads.racesSince),
    fetchMeetEntries(venueCode, meetStart, today),
  ]);
  const gradeByRacer = new Map(meetEntries.map((e) => [e.racer_id, e.grade]));
  const profileGrades = await fetchProfileGrades(users.map((u) => u.racerId).filter((id) => !gradeByRacer.has(id)));
  const since = races[0]?.race_date ?? null;
  const months = since ? monthsBetween(since.slice(0, 7), races.at(-1).race_date.slice(0, 7)) : [];
  const rates = motorRates(runsByMotor);
  const meetEnds = since ? await fetchMeetEnds(venueCode, since, meetStart) : [];
  return {
    state: "ok",
    since,
    months,
    meetEnds,
    motors: users.map((u) => ({
      motor: u.motorNumber,
      racerName: u.racerName,
      grade: gradeByRacer.get(u.racerId) ?? profileGrades.get(u.racerId) ?? null,
      ...rates.get(u.motorNumber),
      monthly: Object.fromEntries(RATE_KEYS.map((k) => [k, monthlyCumulative(runsByMotor.get(u.motorNumber), months, k)])),
      perMeet: Object.fromEntries(RATE_KEYS.map((k) => [k, meetCumulative(runsByMotor.get(u.motorNumber), meetEnds, k)])),
      slots: meetEntries
        .filter((e) => e.motor_number === u.motorNumber && e.race_id.startsWith(today))
        .map((e) => ({ raceNumber: Number(e.race_id.slice(-2)), boat: e.boat_number })),
    })),
  };
}

/**
 * @param {number} venueCode
 * @param {string} meetStart 今節の初日 YYYY-MM-DD（画面の層が race_series から渡す。帯と同じ getSeriesOfDate）
 * @param {string} today YYYY-MM-DD（今日の出番）
 * @returns {Promise<{state: "noGeneration"} | {state: "ok", since: string|null, months: string[], meetEnds: string[],
 *   motors: Array<{motor: number, racerName: string|null, grade: string|null, runs: number,
 *   rate1: number|null, rate2: number|null, rate3: number|null,
 *   monthly: {rate1: Array<number|null>, rate2: Array<number|null>, rate3: Array<number|null>},
 *   perMeet: {rate1: Array<number|null>, rate2: Array<number|null>, rate3: Array<number|null>},
 *   slots: Array<{raceNumber: number, boat: number}>}>}>}
 *   取得の失敗は throw（「データなし」にしない）
 */
export function getVenueMeetMotors(venueCode, meetStart, today) {
  const reads = { motorList: getVenueMotorList, racesSince: getRacesForVenueSince };
  return withCache(`venue-meet-motors-v2-${venueCode}-${meetStart}-${today}`, () =>
    fetchVenueMeetMotors(venueCode, meetStart, today, reads),
  );
}
