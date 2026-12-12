import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { readRaceParam } from "../pure/myRaceParts.js";

/**
 * /my の今日／レースのタブの選び（docs/design/my-dashboard/race-board.md §2、R1a）。レースは URL の ?race= で選び保存しない。
 * 押したタブがあればそれ、無ければ ?race= の有無。読めない ?race= は URL から外して今日のボードに戻し、onInvalid で知らせる。
 * entry は my_race_open の my_entry（入口のボタンが navigate の state で渡す。無ければ direct）
 *
 * @param {() => void} onInvalid
 * @returns {{tab: "today"|"race", pick: (tab: "today"|"race") => void, raceId: string|null, entry: string}}
 */
export function useMyTabs(onInvalid) {
  const location = useLocation();
  const navigate = useNavigate();
  const raceParam = new URLSearchParams(location.search).get("race");
  const raceId = readRaceParam(raceParam);
  // 押したタブは、押した時に開いていたレースの間だけ効かせる（今日のボードの行で別のレースを開いたらレースのタブへ）
  const [picked, setPicked] = useState({ tab: null, raceId: null });
  const invalid = raceParam !== null && !raceId;
  useEffect(() => {
    if (!invalid) return;
    const search = new URLSearchParams(location.search);
    search.delete("race");
    navigate({ pathname: location.pathname, search: search.toString() }, { replace: true, state: location.state });
    onInvalid();
  }, [invalid]); // eslint-disable-line react-hooks/exhaustive-deps -- 読めない id を見た時に1回だけ戻して知らせる
  const tab = picked.tab && picked.raceId === raceId ? picked.tab : raceId ? "race" : "today";
  const pick = (next) => setPicked({ tab: next, raceId });
  return { tab, pick, raceId, entry: location.state?.myEntry ?? "direct" };
}
