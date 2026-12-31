// レースの公式の札「進入固定」「安定板使用」。戻りは 配列（空は札なしを確かめた）・null（未取得）・undefined（読み込み中か取得の失敗）。
// 札は補助の印なので画面の描画を待たせず、失敗しても画面は出す（console.error に残す）。「札なし」とは書かない
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getVenueDayRaceLabels } from "../services/raceQueries4.js";
import { RACE_TAB_PARAM } from "../utils/raceUrlState.js";
import { useResumeTick } from "./useResumeRefresh.js";

/** 会場の1日（YYYY-MM-DD-VV）の札。レースID を渡すとそのレースの札を返す関数を返す（一覧はページで1回だけ呼ぶ） */
export function useVenueDayOfficialLabels(dayVenue) {
  const [loaded, setLoaded] = useState(null);
  const resumeTick = useResumeTick();
  // レース詳細でタブを移ったら読み直す（直前情報を見に来た時に、後から付いた札も出す。2分以内は控えから）。前の札は消さない
  const tab = useSearchParams()[0].get(RACE_TAB_PARAM);
  useEffect(() => {
    if (!dayVenue) return undefined;
    let alive = true;
    getVenueDayRaceLabels(dayVenue)
      .then((rows) => alive && setLoaded({ dayVenue, rows }))
      .catch((error) => console.error("公式の札（進入固定・安定板使用）を読み込めませんでした:", error));
    return () => {
      alive = false;
    };
  }, [dayVenue, resumeTick, tab]);
  if (loaded?.dayVenue !== dayVenue) return () => undefined;
  return (raceId) => loaded?.rows.find((r) => r.race_id === raceId)?.race_labels ?? null;
}

export function useRaceOfficialLabels(raceId) {
  return useVenueDayOfficialLabels(raceId?.slice(0, 13))(raceId);
}
