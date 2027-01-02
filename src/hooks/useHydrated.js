import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * サーバーの描画と hydrate の1回目は false、その後は true。端末の保存・今日の日付で出し分ける部品が、
 * build で作った HTML と食い違わないために使う。createRoot で描く画面では最初の描画から true（今の動きと同じ）。
 */
export const useHydrated = () =>
  useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
