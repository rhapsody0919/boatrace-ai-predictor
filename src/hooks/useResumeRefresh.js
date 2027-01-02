// レース詳細を開いたまま別のアプリから戻った時（visibilitychange）の取り直し。
// 印（tick）を1つ進め、当日の欠場・進入・オッズ・結果を読む hooks が依存に入れて、表示を消さずに読み直す。
// 60秒より古いかは withCache のキーの時間が決める（過去走の集計は依存に入れない）
import { useEffect, useSyncExternalStore } from "react";
import { useParams } from "react-router-dom";
import { getTodayJST } from "../utils/dateUtils";

let state = { tick: 0, failed: false };
const listeners = new Set();
const set = (patch) => {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
};
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const refresh = () => set({ tick: state.tick + 1, failed: false });

export const useResumeTick = () =>
  useSyncExternalStore(subscribe, () => state.tick, () => 0);

/** 読み直しの失敗。前の値は残し、画面が失敗を出す（古い値を新しい顔で残さない） */
export const reportResumeFailure = () => set({ failed: true });

/** レース詳細の画面が1か所で呼ぶ。呼んでいる画面がある間だけ印が進む */
export function useResumeWatcher() {
  const date = useParams().raceId?.slice(0, 10);
  useEffect(() => {
    set({ failed: false });
    if (!date) return undefined;
    // 離れた日。当日のレースを開いたまま日をまたいで戻った時も取り直す
    let leftOn = null;
    const onChange = () => {
      if (document.visibilityState === "hidden") leftOn = getTodayJST();
      else if (date >= (leftOn ?? getTodayJST())) refresh();
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [date]);
  const tick = useResumeTick();
  const failed = useSyncExternalStore(subscribe, () => state.failed, () => false);
  return { tick, failed, retry: refresh };
}
