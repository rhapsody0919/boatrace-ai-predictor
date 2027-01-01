import { useEffect, useState } from "react";
import { getRacerScopedRaceStats } from "../services/racerQueries2.js";
import { recordsBeforeRace } from "../pure/basicInfoStats.js";

const NONE_YET = {};

/**
 * 6艇の選手本人の、そのレースより前の走（getRacerScopedRaceStats の行、withCache で枠別・基本情報タブと共有）。
 * 戻りは { 登番: undefined＝取得中 | null＝取得失敗 | 配列 }。失敗を「0走」に倒さない（BOA-359）。
 * attempt を増やすと取り直す。返事が来るまで、前の回の失敗（null）は返さず取得中に戻す
 */
export function useRacerRunRecords(racerIds, raceId, attempt = 0) {
  const key = (racerIds ?? []).filter(Boolean).join(",");
  const [result, setResult] = useState({ attempt, byRacer: NONE_YET });
  useEffect(() => {
    let cancelled = false;
    const put = (racerId, value) =>
      setResult((prev) => ({
        attempt,
        byRacer: {
          ...(prev.attempt === attempt ? prev.byRacer : NONE_YET),
          [racerId]: value,
        },
      }));
    key
      .split(",")
      .filter(Boolean)
      .forEach((id) => {
        const racerId = Number(id);
        getRacerScopedRaceStats(racerId)
          .then((data) => {
            if (!cancelled) put(racerId, recordsBeforeRace(data, raceId));
          })
          .catch((err) => {
            console.error("データ出走表（選手の出走履歴）取得エラー:", err?.message ?? String(err));
            if (!cancelled) put(racerId, null);
          });
      });
    return () => {
      cancelled = true;
    };
  }, [key, raceId, attempt]);
  return result.attempt === attempt ? result.byRacer : NONE_YET;
}
