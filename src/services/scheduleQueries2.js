/**
 * /today の紹介の行に添える結果の取得（docs/design/today-results/design.md §2）。
 * 朝の digest（scheduleQueries.js の getMorningDigest、30分キャッシュ）とは別の取得にして、結果だけを引き直せるようにする。
 * キャッシュしない（締切の後に入る値のため）。読み取りの失敗は投げる（「結果なし」と取り違えない）。
 */
import { fetchAllByIn } from "./core.js";
import { isRaceCancelled } from "../utils/raceCancellation.js";

const RESULT_COLUMNS =
  "race_id, rank1, rank2, rank3, rank4, rank5, rank6, winning_technique, " +
  "actual_course_1, actual_course_2, actual_course_3, actual_course_4, actual_course_5, actual_course_6";

/**
 * 紹介のレースの結果の行と、中止の印・今の締切。結果の行が無いレースは results に入れない。
 * @param {string[]} raceIds
 * @returns {Promise<{results: Map<string, object>, cancelledRaceIds: Set<string>, startTimes: Map<string, string>}>}
 */
export async function getDigestRaceResults(raceIds) {
  const ids = [...new Set(raceIds.filter(Boolean))];
  if (ids.length === 0) return { results: new Map(), cancelledRaceIds: new Set(), startTimes: new Map() };
  const [resultRows, raceRows] = await Promise.all([
    fetchAllByIn("race_results", RESULT_COLUMNS, "race_id", ids),
    fetchAllByIn("races", "race_id, cancellation_status, start_time", "race_id", ids),
  ]);
  const results = new Map(resultRows.filter((r) => r.rank1 != null).map((r) => [r.race_id, r]));
  // 中止の判定は共通の関数だけ（結果のあるレースは中止にしない。BOA-418・525）
  const cancelledRaceIds = new Set(
    raceRows
      .filter((r) => isRaceCancelled({ cancellationStatus: r.cancellation_status, result: results.get(r.race_id) }))
      .map((r) => r.race_id),
  );
  const startTimes = new Map(raceRows.filter((r) => r.start_time).map((r) => [r.race_id, r.start_time]));
  return { results, cancelledRaceIds, startTimes };
}
