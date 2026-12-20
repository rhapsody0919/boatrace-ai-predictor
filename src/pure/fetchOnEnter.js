/**
 * 要素が画面に入ったら1回だけ onEnter を呼ぶ（部品の「画面に入ったら取る」の核。React に依らない）。
 * rootMargin で少し先（既定 200px）から呼び、取る前の枠の最小の高さが見えるころに取り始める。
 * IntersectionObserver が無い環境は「見えている扱い」で、observe せず、見張りの返す前に onEnter を呼ぶ。
 * 返す関数は見張りをやめる（unmount・要素の入れ替え用）。入った後は自分でやめる（再び入っても呼ばない）。
 * @param {Element|null} el
 * @param {() => void} onEnter
 * @param {{rootMargin?: string, ObserverImpl?: typeof IntersectionObserver}} [options]
 * @returns {() => void}
 */
export function watchEnter(el, onEnter, { rootMargin = "200px 0px", ObserverImpl } = {}) {
  const Impl = ObserverImpl ?? (typeof IntersectionObserver === "undefined" ? null : IntersectionObserver);
  if (!el) return () => {};
  if (!Impl) {
    onEnter();
    return () => {};
  }
  let fired = false;
  const io = new Impl(
    (entries) => {
      if (fired || !entries.some((e) => e.isIntersecting)) return;
      fired = true;
      io.disconnect();
      onEnter();
    },
    { rootMargin },
  );
  io.observe(el);
  return () => io.disconnect();
}

/** IntersectionObserver が使えるか（使えない環境は最初から「入った」扱いにする） */
export function canObserveEnter(ObserverImpl) {
  return Boolean(ObserverImpl ?? (typeof IntersectionObserver === "undefined" ? null : IntersectionObserver));
}
