import { useEffect, useState } from "react";
import { ENTER_ROOT_MARGIN, hasEntered } from "../pure/fetchOnEnter.js";

const globalObserver = () => (typeof IntersectionObserver === "undefined" ? null : IntersectionObserver);

/** IntersectionObserver が使えるか（使えない環境は最初から「入った」扱いにする） */
export function canObserveEnter(ObserverImpl) {
  return Boolean(ObserverImpl ?? globalObserver());
}

/**
 * 要素が画面に入ったら1回だけ onEnter を呼ぶ。入るまで取らず、入った後は自分で見張りをやめる（再び入っても呼ばない）。
 * IntersectionObserver が無い環境は「見えている扱い」で、observe せずに onEnter を呼ぶ。返す関数は見張りをやめる。
 * @param {Element|null} el
 * @param {() => void} onEnter
 * @param {{rootMargin?: string, ObserverImpl?: typeof IntersectionObserver}} [options]
 * @returns {() => void}
 */
export function watchEnter(el, onEnter, { rootMargin = ENTER_ROOT_MARGIN, ObserverImpl } = {}) {
  const Impl = ObserverImpl ?? globalObserver();
  if (!el) return () => {};
  if (!Impl) {
    onEnter();
    return () => {};
  }
  let fired = false;
  const io = new Impl(
    (entries) => {
      if (fired || !hasEntered(entries)) return;
      fired = true;
      io.disconnect();
      onEnter();
    },
    { rootMargin },
  );
  io.observe(el);
  return () => io.disconnect();
}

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
