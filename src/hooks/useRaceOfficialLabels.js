// レースの公式の札「進入固定」「安定板使用」。戻りは 配列（空は札なしを確かめた）・null（未取得）・undefined（読み込み中か取得の失敗）。
// 札は補助の印なので画面の描画を待たせず、失敗しても画面は出す（console.error に残す）。「札なし」とは書かない
import { useEffect, useState } from "react";
import { getVenueDayRaceLabels } from "../services/raceQueries4.js";
import { useResumeTick } from "./useResumeRefresh.js";

export function useRaceOfficialLabels(raceId) {
  const dayVenue = raceId?.slice(0, 13);
  const [loaded, setLoaded] = useState(null);
  const resumeTick = useResumeTick();
  useEffect(() => {
    if (!dayVenue) return undefined;
    let alive = true;
    getVenueDayRaceLabels(dayVenue)
      .then((rows) => alive && setLoaded({ dayVenue, rows }))
      .catch((error) => console.error("公式の札（進入固定・安定板使用）を読み込めませんでした:", error));
    return () => {
      alive = false;
    };
  }, [dayVenue, resumeTick]);
  if (loaded?.dayVenue !== dayVenue) return undefined;
  return loaded.rows.find((r) => r.race_id === raceId)?.race_labels ?? null;
}
