/**
 * /today・/my の一覧に足す展示後の判定。旗が切れていれば何も読まず null。読み込み中は loading、失敗は failed（どちらも「展示後は無し」にしない）。
 * 画面に戻った時に読み直す。
 */
import { useEffect, useState } from "react";
import { getOuterAlertLiveDay } from "../services/predictionQueries6.js";
import { isOuterAlertLiveEnabled } from "../config/featureFlags";
import { getTodayJST } from "../utils/dateUtils";

const EMPTY = { on: new Map(), noCalc: new Set(), versions: new Map(), liveOnlyCount: 0, items: [], entries: new Map(), finish: new Map() };

export function useLiveDayAlerts({ detail = true } = {}) {
  const date = getTodayJST();
  const enabled = isOuterAlertLiveEnabled(date);
  const [state, setState] = useState(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    const onChange = () => document.visibilityState === "visible" && setTick((n) => n + 1);
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [enabled]);
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    getOuterAlertLiveDay(date, { detail })
      .then((day) => alive && setState(day))
      .catch((error) => {
        console.error("展示後のアラートを読み込めませんでした:", error);
        if (alive) setState({ ...EMPTY, failed: true });
      });
    return () => {
      alive = false;
    };
  }, [enabled, date, detail, tick]);
  return enabled ? (state ?? { ...EMPTY, loading: true }) : null;
}
