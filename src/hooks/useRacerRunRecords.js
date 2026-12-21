import { useEffect, useState } from "react";
import { getRacerScopedRaceStats } from "../services/racerQueries2.js";
import { recordsBeforeRace } from "../pure/basicInfoStats.js";

/**
 * 6艇の選手本人の、そのレースより前の走（getRacerScopedRaceStats の行、withCache で枠別・基本情報タブと共有）。
 * 戻りは { 登番: undefined＝取得中 | null＝取得失敗 | 配列 }。失敗を「0走」に倒さない（BOA-359）
 */
export function useRacerRunRecords(racerIds, raceId) {
  const key = (racerIds ?? []).filter(Boolean).join(",");
  const [byRacer, setByRacer] = useState({});
  useEffect(() => {
    let cancelled = false;
    key
      .split(",")
      .filter(Boolean)
      .forEach((id) => {
        const racerId = Number(id);
        getRacerScopedRaceStats(racerId)
          .then((data) => {
            if (!cancelled)
              setByRacer((prev) => ({
                ...prev,
                [racerId]: recordsBeforeRace(data, raceId),
              }));
          })
          .catch((err) => {
            console.error("データ出走表（選手の出走履歴）取得エラー:", err?.message ?? String(err));
            if (!cancelled) setByRacer((prev) => ({ ...prev, [racerId]: null }));
          });
      });
    return () => {
      cancelled = true;
    };
  }, [key, raceId]);
  return byRacer;
}
