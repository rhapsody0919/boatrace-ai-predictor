import { useEffect, useState } from "react";
import { getDigestRaceResults } from "../services/scheduleQueries2.js";

const REFRESH_INTERVAL_MS = 60 * 1000;

/**
 * /today の紹介のレースの結果を引き、結果待ちが残る間だけ60秒ごとに引き直す（design.md §2）。
 * タブが見えていない間は引き直さない。全部が確定か中止になったら止める。失敗は error に持つ（「結果なし」にしない）。
 * enabled=false は何も引かない。poll=false（過去日）は1回だけ引き、結果が無い行が残っても引き直さない。
 * @param {string[]} raceIds 紹介の race_id（重複・null は除く）
 * @param {boolean} [enabled]
 * @param {boolean} [poll]
 * @returns {{results: Map<string, object>, cancelledRaceIds: Set<string>, error: Error|null, loaded: boolean}}
 */
export function useDigestResults(raceIds, enabled = true, poll = true) {
  const key = [...new Set(raceIds.filter(Boolean))].sort().join(",");
  const [state, setState] = useState({ results: new Map(), cancelledRaceIds: new Set(), error: null, loaded: false });

  useEffect(() => {
    if (!enabled || key === "") return undefined;
    const ids = key.split(",");
    let cancelled = false;
    let timer = null;

    const load = async () => {
      let done = false;
      let failed = false;
      try {
        const next = await getDigestRaceResults(ids);
        if (cancelled) return;
        setState({ ...next, error: null, loaded: true });
        done = !poll || ids.every((id) => next.results.has(id) || next.cancelledRaceIds.has(id));
      } catch (error) {
        if (cancelled) return;
        failed = true;
        setState((prev) => ({ ...prev, error, loaded: true }));
      }
      // 失敗は過去日でも引き直す。結果待ちが残るだけでの引き直しは今日だけ
      if (!cancelled && (failed || (!done && poll))) timer = setTimeout(tick, REFRESH_INTERVAL_MS);
    };
    const tick = () => {
      if (document.visibilityState === "visible") load();
      else timer = setTimeout(tick, REFRESH_INTERVAL_MS);
    };
    load();

    return () => {
      cancelled = true;
      if (timer != null) clearTimeout(timer);
    };
  }, [key, enabled, poll]);

  return state;
}
