/**
 * トップ・/today・/my の AI予想の節（OuterAlertSection.jsx）の取得と、トップのスマホの畳みの開閉。
 */
import { useCallback, useEffect, useId, useState } from "react";
import { fetchAbsentRows, getAiPicksDay, getOuterAlertDay } from "../services/predictionQueries5.js";
import { cancelledAlertCount, droppedAlerts, listAlerts } from "../pure/outerAlert.js";
import { allPicksRemoved, listPicks } from "../pure/todayAiPicks.js";
import { getTodayJST } from "../utils/dateUtils";

const alertsState = (day) => ({
  status: "ok",
  day,
  items: listAlerts(day),
  dropped: droppedAlerts(day),
  cancelled: cancelledAlertCount(day),
  absentFailed: day.absentFailed,
  entries: day.entries,
  finish: day.finishByRace,
});

const picksState = (day) => ({ status: "ok", day, items: listPicks(day), predicted: day.predictions.length, allRemoved: allPicksRemoved(day), absentFailed: day.absentFailed });

/** 欠場の読み直しに成功した行を、読み込み済みの材料に入れる */
const withAbsentBoats = (day, rows) => ({ ...day, absentBoats: new Set(rows.map((r) => `${r.race_id}:${r.boat_number}`)), absentFailed: false });
const withAbsentRaces = (day, rows) => ({ ...day, absentRaceIds: new Set([...day.absentRaceIds, ...rows.map((r) => r.race_id)]), absentFailed: false });

function useDayState(load, toState, withAbsent, failedText) {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let alive = true;
    load(getTodayJST())
      .then((day) => alive && setState(toState(day)))
      .catch((error) => {
        console.error(failedText, error);
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, [load, toState, failedText]);
  const applyAbsent = useCallback((rows) => setState((s) => (s.status === "ok" ? toState(withAbsent(s.day, rows)) : s)), [toState, withAbsent]);
  return { ...state, applyAbsent };
}

export const useTodayAlerts = () => useDayState(getOuterAlertDay, alertsState, withAbsentBoats, "外枠が絡みやすいレースを読み込めませんでした:");

export const usePicksDay = () => useDayState(getAiPicksDay, picksState, withAbsentRaces, "今日の AI予想を読み込めませんでした:");

/** 欠場の読みだけを1回やり直し、成功したら2つの節の両方に入れる。失敗した時はどちらも今のまま */
export function useAbsentRetry(...sections) {
  const [busy, setBusy] = useState(false);
  // また失敗した時に、文が変わらないと押せていないように見える
  const [failures, setFailures] = useState(0);
  const onRetry = async () => {
    setBusy(true);
    const ids = sections.flatMap((s) => s.day?.predictions.map((p) => p.race_id) ?? []);
    const rows = await fetchAbsentRows([...new Set(ids)]);
    if (rows === null) setFailures((n) => n + 1);
    else sections.forEach((s) => s.applyAbsent(rows));
    setBusy(false);
  };
  const again = failures > 0 ? `（再読み込みの失敗 ${failures}回）` : "";
  return { again, onRetry, busyLabel: busy ? "読み込み中" : null };
}

/** on が偽（PC・/today・/my）なら畳まない（常に open） */
export function useMobileFold(on) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return { on, open: !on || open, id, toggle: () => setOpen((v) => !v) };
}
