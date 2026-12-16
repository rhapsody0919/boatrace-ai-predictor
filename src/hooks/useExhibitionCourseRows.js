import { useEffect, useState } from "react";
import { getRaceMotorMaintenanceBreakdown } from "../services/motorQueries6.js";
import { todayCourseOf } from "../pure/exhibitionCourse.js";

/**
 * 展示進入（exhibition_course）を含む整備の行。直前情報タブ・思考アシストと同じ取得（キャッシュ共有）。
 * 取得中・失敗は null。ST考察の進入は補助なので、取れなければ枠なり想定のまま出す（失敗はログに残す）
 */
export function useExhibitionCourseRows(raceId) {
  const [result, setResult] = useState({ raceId: null, rows: null });

  useEffect(() => {
    if (!raceId) return undefined;
    let cancelled = false;
    getRaceMotorMaintenanceBreakdown(raceId)
      .then(({ rows }) => {
        if (!cancelled) setResult({ raceId, rows });
      })
      .catch((err) => {
        console.error("展示進入の取得エラー:", err?.message ?? String(err));
        if (!cancelled) setResult({ raceId, rows: null });
      });
    return () => {
      cancelled = true;
    };
  }, [raceId]);

  return result.raceId === raceId ? result.rows : null;
}

/**
 * 展示（スタート展示）が済んでいるか。展示進入が入った艇が1艇でもあれば済み。取得中・失敗・展示の前は false。
 * 直前情報タブの「展示済」の印用（ご意見 12/15: ST・展示タイムの場所が見つけにくい）
 */
export function useIsExhibited(raceId) {
  const rows = useExhibitionCourseRows(raceId);
  return (rows ?? []).some(
    (r) => r.is_absent !== true && !todayCourseOf([r], Number(r.boat_number)).assumed,
  );
}

/** 展示進入の行と、選んだ選手の今日のコース（展示の前・取得失敗・選手なしは艇番／null） */
export function useTodayCourse(raceId, selectedPlayer) {
  const maintenanceRows = useExhibitionCourseRows(raceId);
  const today = selectedPlayer
    ? todayCourseOf(maintenanceRows, selectedPlayer.number)
    : null;
  // course は枠別情報タブの表へそのまま渡す props（todayCourse・courseFromExhibition）
  const course = {
    todayCourse: today?.course ?? null,
    courseFromExhibition: today != null && !today.assumed,
  };
  return { maintenanceRows, course };
}
