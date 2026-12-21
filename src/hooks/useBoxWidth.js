import { useLayoutEffect, useRef, useState } from "react";
import { useMinWidth } from "./useMinWidth.js";

/**
 * 図の枠の幅（px）と、その幅での字の大きさ。図の座標の幅を枠の幅にそろえる（viewBox を枠に合わせる）と、
 * 座標の1が画面の1pxになり、字は枠の幅に依らず fontSize のままの大きさで読める（固定の幅の viewBox を縮め・伸ばすと字も縮み・伸びる）。
 * 字の目安はスマホ・タブレット（1023px 以下）11px、PC（1024px 以上）13px（表の線の流用で、グラフ用の根拠は無い）。
 * 描く前（useLayoutEffect）に測り、測る前は fallback の幅で描く
 * @param {number} fallback 測る前の座標の幅
 * @param {number} minWidth 座標の幅の下限（軸と札の置き場）
 * @returns {[import("react").RefObject<SVGSVGElement>, number, number]} 図に付ける ref・座標の幅・字の大きさ
 */
export function useBoxWidth(fallback, minWidth = 240) {
  const ref = useRef(null);
  const [w, setW] = useState(fallback);
  const pc = useMinWidth(1024);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = (px) => setW(Math.max(minWidth, Math.floor(px)));
    read(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([entry]) => read(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [minWidth]);
  return [ref, w, pc ? 13 : 11];
}
