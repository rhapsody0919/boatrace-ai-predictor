import { useEffect, useState } from "react";
import { useHydrated } from "./useHydrated.js";

const VISITED_KEY = "boatai:visited-before";

export function useFirstVisit() {
  const hydrated = useHydrated();
  // サーバーに端末の保存は無い。端末では下の effect が書く前の値を読んでおく
  const [isFirstVisit] = useState(
    () => typeof window !== "undefined" && localStorage.getItem(VISITED_KEY) !== "true",
  );

  useEffect(() => {
    localStorage.setItem(VISITED_KEY, "true");
  }, []);

  // hydrate の1回目はサーバーと同じ false。createRoot の画面では最初の描画から保存の値
  return hydrated && isFirstVisit;
}
