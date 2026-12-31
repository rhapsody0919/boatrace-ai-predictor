/**
 * 展示後の予想のカードが使う取得（展示の値・展示の進入・オリジナル展示・今節の前の走の展示タイム順位）。
 * 失敗は「まだ無い」にせず status: "error"。カードを描く時だけ呼ぶ（旗が切れていればカードごと無い）。
 */
import { useEffect, useState } from "react";
import { getMeetExhibitionRunsOfRace } from "../services/meetQueries.js";
import { getRaceExhibitionBasics } from "../services/raceQueries2.js";
import { getRaceOriginalExhibition } from "../services/raceQueries4.js";
import { getRaceMotorMaintenanceBreakdown } from "../services/motorQueries6.js";
import { dropExhibitionCardCache } from "../services/predictionQueries6.js";
import { meetRanksOf } from "../pure/exhibitionStoryInput.js";

const BOATS = [1, 2, 3, 4, 5, 6];

/** 艇番の順の、今節の前の走の展示タイム順位 */
async function fetchPrevRanks(raceId, players) {
  const own = BOATS.map((boat) => players.find((x) => x.number === boat));
  const { runs, timeRows } = await getMeetExhibitionRunsOfRace(own, raceId);
  return runs.map((list) => meetRanksOf(list, timeRows));
}

async function fetchCardData(raceId, players) {
  const [basics, maintenance, original] = await Promise.all([
    getRaceExhibitionBasics(raceId),
    getRaceMotorMaintenanceBreakdown(raceId),
    getRaceOriginalExhibition(raceId),
  ]);
  // 今節の走は、展示の行がある時だけ読む（展示の前は表を出さない）
  const prevRanks = basics.some((r) => r.time != null) ? await fetchPrevRanks(raceId, players) : BOATS.map(() => []);
  return { basics, entryRows: maintenance.rows, original, prevRanks };
}

/** arrived は展示後の行が届いたか。届いた時と読み直しの時に控えを捨てて読み直す */
export function useExhibitionCardData(raceId, players, arrived) {
  const [state, setState] = useState({ status: "loading" });
  const [retries, setRetries] = useState(0);
  // players は描き直しのたびに別の配列になるので、選手の並びで取り直す
  const key = players.map((p) => `${p.number}:${p.racerId}:${p.motorNumber}`).join(",");
  useEffect(() => {
    let alive = true;
    if (arrived || retries > 0) dropExhibitionCardCache(raceId);
    fetchCardData(raceId, players)
      .then((data) => alive && setState({ raceId, status: "ok", ...data }))
      .catch((error) => {
        console.error("展示の値を読み込めませんでした:", error);
        if (alive) setState({ raceId, status: "error" });
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raceId, key, arrived, retries]);
  const reload = () => {
    setState({ status: "loading" });
    setRetries((n) => n + 1);
  };
  return state.raceId === raceId ? { ...state, reload } : { status: "loading" };
}
