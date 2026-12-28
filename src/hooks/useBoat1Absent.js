import { useEffect, useRef, useState } from "react";
import { reportResumeFailure, useResumeTick } from "./useResumeRefresh.js";
import { getRaceExhibitionBasics } from "../services/raceQueries2.js";

/**
 * 直前情報で1号艇が欠場になったか（朝の生成の後の欠場。一覧・ホームは朝の値のまま、詳細だけカードを隠す。plan §1）。
 * 取得に失敗したときは分からないので隠さない（カードの値自体は朝の時点で正しい）。
 * 同じタブの出現パターン（1号艇に固定）も同じ判定で隠す
 */
export function useBoat1Absent(raceId) {
  const [state, setState] = useState({ raceId: null, absent: false });
  // 別のアプリから戻った時も読み直す（失敗したら前の判定を残す）
  const resumeTick = useResumeTick();
  const mountedTick = useRef(resumeTick);
  useEffect(() => {
    if (!raceId) return undefined;
    let alive = true;
    getRaceExhibitionBasics(raceId)
      .then((rows) => {
        if (alive)
          setState({
            raceId,
            absent: rows.some((r) => r.boat === 1 && r.absent),
          });
      })
      .catch((error) => {
        // 補助の信号なので画面の失敗にはしない。原因を追えるよう記録だけ残す
        console.warn(
          `直前情報の欠場の取得に失敗（${raceId}）: ${error?.message}`,
        );
        if (alive && resumeTick !== mountedTick.current) reportResumeFailure();
      });
    return () => {
      alive = false;
    };
  }, [raceId, resumeTick]);
  return state.raceId === raceId && state.absent;
}
