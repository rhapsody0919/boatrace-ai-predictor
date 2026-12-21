import { useEffect, useState } from "react";
import { getRacerFlyingMaterial } from "../services/racerQueries6.js";
import { latestFlyingLate, officialPeriodStart } from "../pure/racerLatestEntry.js";
import { getTodayJST } from "../utils/dateUtils.js";

/**
 * 選手ページの見出しの F・L の本数（最新の出走表の行の本数に、その行以降の F の走を足す。今日と同じ期の中だけ。数え方は latestFlyingLate）。
 * 補助の札なので、取れなければ札を出さない（見出しごと消さない。失敗はログに残す）
 */
export function useLatestFlyingLate(racerId) {
  const [load, setLoad] = useState(null);
  useEffect(() => {
    let cancelled = false;
    const today = getTodayJST();
    getRacerFlyingMaterial(racerId, officialPeriodStart(today))
      .then(({ entries, flyingKeys }) => {
        if (!cancelled) setLoad({ racerId, value: latestFlyingLate(entries, flyingKeys, today) });
      })
      .catch((err) => {
        console.error("見出しの F・L の取得エラー:", err?.message ?? String(err));
        if (!cancelled) setLoad({ racerId, value: null });
      });
    return () => {
      cancelled = true;
    };
  }, [racerId]);
  return load?.racerId === racerId ? load.value : null;
}
