import { useEffect, useState } from "react";
import { canObserveEnter, watchEnter } from "../pure/fetchOnEnter.js";

/**
 * 部品が画面に入ったら取り始める合図（/my のオッズなど重い部品用。自動の取り直しはしない）。
 * 返す ref を部品の枠に付け、`entered` が true になったら取る。いちど true になったら戻さない（この部品の間だけ。
 * 再訪では新しく数える）。`useVisibleOnce` は鍵ごとにモジュール全体で1回だけなので、取りの開始には使えない。
 * IntersectionObserver が無い環境は最初から true（見えている扱い）。
 * @param {{rootMargin?: string}} [options]
 * @returns {[(el: Element|null) => void, boolean]}
 */
export function useFetchOnEnter({ rootMargin } = {}) {
  const [el, setEl] = useState(null);
  const [entered, setEntered] = useState(() => !canObserveEnter());
  useEffect(() => {
    if (!el || entered) return undefined;
    return watchEnter(el, () => setEntered(true), { rootMargin });
  }, [el, entered, rootMargin]);
  return [setEl, entered];
}
