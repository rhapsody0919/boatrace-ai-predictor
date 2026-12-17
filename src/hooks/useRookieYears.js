import { useEffect, useState } from "react";
import { getRookieYearsByRacer } from "../services/racerQueries5.js";

/**
 * 出走表の新人の札（1年目・2年目）の Map（登録番号の文字列 → {year, period}）。札を出さない選手は入らない。
 * 札は補助表示なので、取得中・失敗は空の Map（表ごと消さない）。失敗は console に残す。
 * 選手の並びが替わったら取り直す（ids は登録番号の配列。同じ並びなら同じ取得）
 */
const EMPTY = new Map();
export function useRookieYears(ids) {
  const key = ids.filter(Boolean).join(",");
  const [result, setResult] = useState({ key: "", map: EMPTY });
  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    getRookieYearsByRacer(key.split(","))
      .then((map) => !cancelled && setResult({ key, map }))
      .catch((e) => console.error("新人の札の材料を読み込めませんでした:", e));
    return () => {
      cancelled = true;
    };
  }, [key]);
  return result.key === key ? result.map : EMPTY;
}
