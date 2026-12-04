/**
 * 全国・全場の表（src/components/analysis/AllVenuesBoard*.jsx）の取得の状態と、表の字の決まり。
 * 取得を1回走らせ、失敗は state に持つ（失敗を「データなし」にしない）。retry で取り直す
 */
import { useEffect, useState } from "react";

// 30件未満は灰の字（偶然でぶれやすい。docs/knowledge/number-wording.md）
export const MIN_N = 30;
export const p1 = (v) => (v == null ? "—" : v.toFixed(1));
export const md = (day) => (day ? `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}` : "");

/** 全国から外した会場の名前（場コード順） */
export const excludedNames = (board, t) =>
  board.venues.filter((v) => v.status !== "ok").map((v) => t(`venues.${v.venueCode}`));

export function useAllVenuesBoard(load) {
  const [state, setState] = useState({ board: null, error: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    load()
      .then((board) => alive && setState({ board, error: null }))
      .catch((error) => alive && setState({ board: null, error }));
    return () => {
      alive = false;
    };
  }, [load, attempt]);
  return { ...state, retry: () => setAttempt((a) => a + 1) };
}
