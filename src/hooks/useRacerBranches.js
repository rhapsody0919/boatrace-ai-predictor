import { useEffect, useState } from "react";
import { getRacerBranches } from "../services/racerQueries5.js";

/**
 * 地元の札の材料（登録番号の文字列 → 支部）の Map。札は補助表示なので、取得中・失敗は空の Map（欄ごと消さない）。
 * 失敗は console に残す。選手の並びが替わったら取り直す
 */
const EMPTY = new Map();
export function useRacerBranches(ids) {
  const key = ids.filter(Boolean).join(",");
  const [result, setResult] = useState({ key: "", map: EMPTY });
  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    getRacerBranches(key.split(","))
      .then((map) => !cancelled && setResult({ key, map }))
      .catch((e) => console.error("地元の札の材料を読み込めませんでした:", e));
    return () => {
      cancelled = true;
    };
  }, [key]);
  return result.key === key ? result.map : EMPTY;
}
