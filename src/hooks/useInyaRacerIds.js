import { useEffect, useState } from "react";
import { getRaceFrontTakingByRacer } from "../services/racerQueries6.js";

// 札の対象の選手と、その前付けの件数（母数の走・前付けの走）。DB 側で数えた前付けの件数（getRaceFrontTakingByRacer、6選手で1回）を使い、このレースより前の走で判定する。
// 結果は「raceId:racerId」→ 件数の表で持ち、別のレースの値を混ぜない。取得に失敗したら札なし（欄そのものは崩さない）
export function useInyaRacerIds(rows, raceId) {
  const [found, setFound] = useState(() => new Map());
  const racerKey = rows.map((r) => r.racerId ?? "").join(",");
  useEffect(() => {
    const racerIds = racerKey.split(",").filter(Boolean);
    if (!raceId || racerIds.length === 0) return undefined;
    let cancelled = false;
    getRaceFrontTakingByRacer(racerIds, raceId)
      .then((byRacer) => {
        if (cancelled) return;
        const inya = racerIds.filter((racerId) => byRacer[racerId]?.isInya);
        if (inya.length === 0) return;
        setFound(
          (prev) =>
            new Map([
              ...prev,
              ...inya.map((racerId) => [
                `${raceId}:${racerId}`,
                { runs: byRacer[racerId].runs, taken: byRacer[racerId].taken },
              ]),
            ]),
        );
      })
      .catch((err) => {
        console.error("前付けの傾向の取得エラー:", err?.message);
      });
    return () => {
      cancelled = true;
    };
  }, [racerKey, raceId]);
  return found;
}
