import { useEffect } from "react";

const USER_EVENTS = ["wheel", "touchstart", "keydown", "pointerdown"];
const HOLD_MS = 5000;

/**
 * URL が #<id> のとき、その要素が出たら1回だけヘッダーのすぐ下まで動かす（/my の「詳しく →」で選手ページの節へ等）。
 * 節は取りの後に出て、上の欄も後から伸びるので、5秒はページの高さの変化に合わせ直し、利用者が触ったらやめる。
 * 会場ページは着地点の決まり（VenueRaceListPageScroll.js の useLandingScroll）の中で同じことをする
 */
export function useHashLanding(id, ready) {
  useEffect(() => {
    if (!ready || window.location.hash !== `#${id}`) return undefined;
    const el = document.getElementById(id);
    if (!el) return undefined;
    const align = () => {
      const header = document.querySelector(".app-header")?.getBoundingClientRect().height ?? 0;
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - header - 8 });
    };
    align();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(align);
    observer?.observe(document.body);
    const stop = () => {
      observer?.disconnect();
      clearTimeout(timer);
      USER_EVENTS.forEach((type) => window.removeEventListener(type, stop));
    };
    const timer = setTimeout(stop, HOLD_MS);
    USER_EVENTS.forEach((type) => window.addEventListener(type, stop, { passive: true }));
    return stop;
  }, [id, ready]);
}
