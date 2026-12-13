/**
 * 思考アシストの深掘りで、6艇の今節の点を日ごとの線にする材料（R-205）。
 * 節の取得は今節タブと同じ `getMeetScoreboard`（withCache の鍵はレース単位）なので、
 * 今節タブを先に開いていれば取得は増えない。深掘りを開いたときだけ取る。
 * 6艇の選手は出走表（useDatePredictions、ページと同じ取得の共有）から引く
 */
import { useMemo } from "react";
import { useAnalogyResource } from "./useAnalogyV16";
import { useDatePredictions } from "./useDatePredictions";
import { getMeetScoreboard } from "../services/meetQueries2.js";
import { parseRaceId } from "../utils/raceId";

/**
 * @param {string} raceId
 * @param {boolean} enabled 深掘りを開いているか
 * @returns {{board: {status: string, data: object|null, retry: () => void}, players: Array<{boat: number, racerId: number}>,
 *   playersLoading: boolean, playersError: string|null}} playersError は useDatePredictions の error（取得失敗は FETCH_FAILED_ERROR）。
 *   players が空でも、読み込み中・失敗・そのレースが無い、を呼び手が見分けられる
 */
export function useAssistMeetBoard(raceId, enabled) {
  const parsed = parseRaceId(raceId);
  const { races, loading: playersLoading, error: playersError } = useDatePredictions(parsed?.date);
  const players = useMemo(
    () =>
      (races.find((r) => r.raceId === raceId)?.players ?? [])
        .map((p) => ({ boat: Number(p.number), racerId: Number(p.racerId) }))
        .filter((p) => p.boat && p.racerId),
    [races, raceId],
  );
  const board = useAnalogyResource(
    `assist-meetboard|${raceId}`,
    () => getMeetScoreboard(raceId, parsed.venueCode),
    Boolean(parsed) && enabled,
  );
  return { board, players, playersLoading, playersError };
}
