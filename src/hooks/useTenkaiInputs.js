import { useEffect, useState } from "react";
import { getRaceMotorMaintenanceBreakdown } from "../services/motorQueries6.js";
import { getRacerCourseExpected } from "../services/racerQueries12.js";

const LOADING = { status: "loading", value: null };

// 取得の成否を持つ。失敗を「展示前」「期待なし」に化けさせないため、status を値と別に返す
function useSettled(key, load) {
  const [state, setState] = useState({ key: null, ...LOADING });
  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    load()
      .then((value) => !cancelled && setState({ key, status: "ready", value }))
      .catch((error) => {
        console.error("展開の材料の取得エラー:", error?.message ?? String(error));
        if (!cancelled) setState({ key, status: "failed", value: null });
      });
    return () => {
      cancelled = true;
    };
    // load は key から決まる
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state.key === key ? state : { key, ...LOADING };
}

/**
 * 展開の材料カードの入力。展示の行（展示タイム・展示進入。直前情報タブと同じ取得でキャッシュ共有）と、縦線の期待。
 * どちらも { status: "loading"|"ready"|"failed", value }
 */
export function useTenkaiInputs(raceId, racerIds) {
  const idsKey = racerIds.filter((id) => id != null).join(",");
  const exhibition = useSettled(raceId ? `ex:${raceId}` : null, () =>
    getRaceMotorMaintenanceBreakdown(raceId).then(({ rows }) => rows),
  );
  const expected = useSettled(idsKey ? `exp:${idsKey}` : null, () =>
    getRacerCourseExpected(idsKey.split(",")),
  );
  return { exhibition, expected };
}
