import { useEffect } from "react";

/**
 * AdSense の下に貼り付くアンカー広告が出ている間、その見えている高さを :root の --ad-anchor-bottom に入れる。
 * レース詳細の下の移動の帯（RaceBottomNav）を広告の上へ持ち上げ、帯を覆わせない（オーナー 2026-12-09、日和の型）。
 * 広告そのものには触れない（位置・大きさを変えるのは AdSense の規約で禁じられる）。自前の部品だけを動かす。
 * アンカーの ins は data-anchor-status を持つ（AdSense の自動広告が足す。付く場所は未検証なので body の下全体を見る）。
 */
const ANCHOR = "ins.adsbygoogle[data-anchor-status]";
const VAR = "--ad-anchor-bottom";

// 画面の下端に付いて見えているアンカーの高さ（上のアンカー・畳まれて外れた物・無い物は 0）
function visibleBottomAnchorHeight() {
  const vh = window.innerHeight;
  let height = 0;
  for (const el of document.querySelectorAll(ANCHOR)) {
    const r = el.getBoundingClientRect();
    const atBottom = r.bottom >= vh - 1 && r.top > vh / 2;
    if (atBottom && r.height > 0) height = Math.max(height, Math.round(vh - r.top));
  }
  return height;
}

export function useAdAnchorOffset(enabled) {
  useEffect(() => {
    // 観測の API が無い所（ボット向け HTML を Node で描く verify-bot-race-function 等）では何もしない
    if (!enabled || typeof ResizeObserver === "undefined" || typeof MutationObserver === "undefined") return undefined;
    const root = document.documentElement;
    const update = () => root.style.setProperty(VAR, `${visibleBottomAnchorHeight()}px`);
    const resize = new ResizeObserver(update);
    const attrs = new MutationObserver(update);
    const watched = new WeakSet();
    // アンカーが足されたら、その大きさと属性（表示・畳み）の変化を見る
    const watch = () => {
      for (const el of document.querySelectorAll(ANCHOR)) {
        if (watched.has(el)) continue;
        watched.add(el);
        resize.observe(el);
        attrs.observe(el, { attributes: true, attributeFilter: ["style", "data-anchor-status"] });
      }
      update();
    };
    // 足し引きされる要素だけを見る（属性の変化を body の下全体で見ると重い）
    const isAnchor = (n) => n.nodeType === 1 && (n.matches(ANCHOR) || n.querySelector(ANCHOR));
    const added = new MutationObserver((records) => {
      if (records.some((r) => [...r.addedNodes].some(isAnchor))) watch();
      else if (records.some((r) => [...r.removedNodes].some(isAnchor))) update();
    });
    added.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", update);
    watch();
    return () => {
      added.disconnect();
      attrs.disconnect();
      resize.disconnect();
      window.removeEventListener("resize", update);
      root.style.removeProperty(VAR);
    };
  }, [enabled]);
}
