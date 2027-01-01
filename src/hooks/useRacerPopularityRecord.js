/** 「人気と実際の勝ち数」の読み。出走表（6人）と選手ページ（1人）が使う */
import { useCallback, useEffect, useState } from "react";
import { getRacerPopularityRows } from "../services/racerQueries16.js";
import { toPopularityView } from "../pure/racerPopularityView.js";
import { isRacerPopularityEnabled } from "../config/featureFlags.js";

/**
 * @param {Array<number|string|null|undefined>} racerIds 空なら読まない
 * @param {string|null|undefined} before この日の前日までを足す（YYYY-MM-DD）
 * @returns {{view: ReturnType<typeof toPopularityView>, loading: boolean, failed: boolean, reload: () => void}}
 *   view が null の間（旗が切・読み込み中・読めない）は値を出さない。読めたが集計の行が無いときは view.counted が false
 */
export function useRacerPopularityRecord(racerIds, before) {
  const key = before && isRacerPopularityEnabled() ? racerIds.map(Number).filter(Number.isInteger).join(",") : "";
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ for: "", view: null, failed: false });
  const requested = key ? `${before}:${key}:${attempt}` : "";

  useEffect(() => {
    if (!requested) return undefined;
    let cancelled = false;
    getRacerPopularityRows(key.split(",").map(Number), before)
      .then((rows) => {
        if (!cancelled) setState({ for: requested, view: toPopularityView(rows), failed: false });
      })
      .catch((error) => {
        console.error("人気と実際の勝ち数の取得に失敗:", error?.message ?? error);
        if (!cancelled) setState({ for: requested, view: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [requested, key, before]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  // 前のレース・前の選手の値は出さない
  const current = state.for === requested && requested !== "";
  const loading = requested !== "" && !current;
  return { view: current ? state.view : null, loading, failed: current && state.failed, reload };
}
