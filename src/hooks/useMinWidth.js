import { useEffect, useState } from "react";
import { useHydrated } from "./useHydrated";

/**
 * 画面の幅が px 以上か（matchMedia）。PC の配置（pc-zero）だけを、スマホの DOM を変えずに足すために使う
 * @param {number} px
 * @returns {boolean}
 */
export function useMinWidth(px) {
  const query = `(min-width: ${px}px)`;
  const read = () =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(query).matches
      : false;
  const hydrated = useHydrated();
  const [matches, setMatches] = useState(read);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [query]);
  // サーバーと hydrate の1回目は幅が分からないのでスマホの形
  return hydrated && matches;
}
