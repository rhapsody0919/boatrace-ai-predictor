import { useDatePredictions } from "./useDatePredictions";
import { parseRaceId } from "../pure/raceId.js";

/**
 * /my のレースの部品が使う「このレースの出走表（6艇）」。出走表の部品・今節の得点率の部品と同じ取り（useDatePredictions。鍵を共有）。
 * race は見つかるまで null。error は race が無いときの取得失敗だけ（取れた後の再取得の失敗で部品を落とさない）
 * @returns {{ race: object|null, sortedPlayers: object[], venueCode: string|null, loading: boolean, failed: boolean }}
 */
export function useMyRaceEntry(raceId) {
  const { races, loading, error } = useDatePredictions(parseRaceId(raceId)?.date);
  const race = races.find((r) => r.raceId === raceId) ?? null;
  const sortedPlayers = [...(race?.players ?? [])].sort((a, b) => a.number - b.number);
  return { race, sortedPlayers, venueCode: race?.venueCode ?? null, loading, failed: Boolean(error) && !race };
}
