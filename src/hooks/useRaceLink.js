import { createContext, useContext } from "react";
import { useLocalizedPath } from "./useLocalizedPath";

/**
 * レースの行の行き先。既定はレース詳細（/race/<id>）。/my の今日のボードの中では RaceLinkContext に true を入れ、
 * 同じ /my のレースボード（/my?race=<id>）を開く（docs/design/my-dashboard/race-board.md §2 の入口。my_entry は today_board）
 */
export const RaceLinkContext = createContext(false);

/** @returns {(raceId: string) => {to: string, state?: {myEntry: string}}} */
export function useRaceLink() {
  const toMyBoard = useContext(RaceLinkContext);
  const localize = useLocalizedPath();
  return (raceId) =>
    toMyBoard ? { to: `/my?race=${raceId}`, state: { myEntry: "today_board" } } : { to: localize(`/race/${raceId}`) };
}
