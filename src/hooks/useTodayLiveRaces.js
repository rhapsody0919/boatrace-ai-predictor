import { useEffect, useState } from "react";
import { getRaces } from "../services/scheduleQueries.js";
import { liveRacesOfVenues } from "../pure/todayLiveRaces.js";
import { isRaceCancelled } from "../utils/raceCancellation.js";

/** 応答の日付が画面の日付と違う（日付をまたいだ・朝の切り替わり前）・0件は null（朝の値のまま出す） */
async function loadLiveRaces(date) {
  const result = await getRaces();
  if (!result?.success || !Array.isArray(result.data)) throw new Error("今日のレースを取得できなかった");
  const live = liveRacesOfVenues(result.data, isRaceCancelled);
  return [...live.raceIds].some((id) => id?.startsWith(`${date}-`)) ? live : null;
}

/**
 * /today の当日の開催数と注意度の総数に使う、今日の全レースの今の締切と中止。画面を開いた時に1回引く。
 * 取得前・失敗・過去日（enabled=false）は null。数の補いなので、失敗しても画面は朝の値で出す。
 * @param {string} date YYYY-MM-DD
 * @param {boolean} enabled
 * @returns {ReturnType<typeof liveRacesOfVenues>|null}
 */
export function useTodayLiveRaces(date, enabled) {
  const [state, setState] = useState({ date: null, live: null });
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    loadLiveRaces(date).then(
      (live) => alive && setState({ date, live }),
      (error) => console.error("今のレース数の取得に失敗（朝の数で出す）:", error),
    );
    return () => {
      alive = false;
    };
  }, [date, enabled]);
  return enabled && state.date === date ? state.live : null;
}
