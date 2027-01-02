/**
 * トップ・/today・/my の AI予想の節（OuterAlertSection.jsx）の取得と、トップのスマホの畳みの開閉。
 */
import { useEffect, useId, useState } from "react";
import { getAiPicksDay, getOuterAlertDay } from "../services/predictionQueries5.js";
import { cancelledAlertCount, droppedAlerts, listAlerts } from "../pure/outerAlert.js";
import { allPicksRemoved, listPicks } from "../pure/todayAiPicks.js";
import { getTodayJST } from "../utils/dateUtils";

export function useTodayAlerts() {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let alive = true;
    getOuterAlertDay(getTodayJST())
      .then(
        (day) =>
          alive &&
          setState({
            status: "ok",
            items: listAlerts(day),
            dropped: droppedAlerts(day),
            cancelled: cancelledAlertCount(day),
            absentFailed: day.absentFailed,
            entries: day.entries,
            finish: day.finishByRace,
          }),
      )
      .catch((error) => {
        console.error("外枠が絡みやすいレースを読み込めませんでした:", error);
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

export function usePicksDay() {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let alive = true;
    getAiPicksDay(getTodayJST())
      .then((day) => alive && setState({ status: "ok", items: listPicks(day), predicted: day.predictions.length, allRemoved: allPicksRemoved(day), absentFailed: day.absentFailed }))
      .catch((error) => { console.error("今日の AI予想を読み込めませんでした:", error); if (alive) setState({ status: "error" }); });
    return () => { alive = false; };
  }, []);
  return state;
}

/** on が偽（PC・/today・/my）なら畳まない（常に open） */
export function useMobileFold(on) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return { on, open: !on || open, id, toggle: () => setOpen((v) => !v) };
}
