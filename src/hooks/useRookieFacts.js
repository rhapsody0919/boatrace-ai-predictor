/** 着順の見込みの表に添える、新人の艇の記録の1行（OuterAlertPredictionCards.jsx） */
import { useEffect, useState } from "react";
import { getRookieDaily } from "../services/predictionQueries5.js";
import { rookieFactLine } from "../pure/outerAlertRookie.js";

const BOATS = [1, 2, 3, 4, 5, 6];

// 新人の艇の事実の1行（rookie_daily）。艇番→文。新人がいないレースは読まない
export function useRookieFacts(raceId, row) {
  const boats = BOATS.filter((b) => row.p_top3_rookie?.[b - 1] != null);
  const key = boats.map((b) => row.racer_ids[b - 1]).join(",");
  const [state, setState] = useState({ status: "ok", lines: new Map() });
  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    const raceDate = raceId.slice(0, 10);
    getRookieDaily(raceDate, key.split(",").map(Number))
      .then((recs) => {
        if (!alive) return;
        const byId = new Map(recs.map((r) => [r.racer_id, r]));
        const lines = new Map();
        for (const b of BOATS) {
          const rec = byId.get(row.racer_ids[b - 1]);
          if (row.p_top3_rookie?.[b - 1] != null && rec) lines.set(b, rookieFactLine(rec, raceDate));
        }
        setState({ status: "ok", lines });
      })
      .catch((error) => {
        console.error("新人の記録を読み込めませんでした:", error);
        if (alive) setState({ status: "error", lines: new Map() });
      });
    return () => {
      alive = false;
    };
  }, [raceId, key, row]);
  return state;
}
