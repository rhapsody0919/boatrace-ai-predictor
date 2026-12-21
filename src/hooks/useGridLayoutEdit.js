import { useEffect, useState } from "react";
import { useDragOrder } from "./useMyBoardEdit.js";
import { useGridDrag, useWideScreen } from "./useGridDrag.js";
import { COLS, ROW_PX, drawOrder, posOf, resolvePositions } from "../pure/layoutPos.js";
import { GAP_PX } from "../pure/layoutGrid.js";
import { moveTo as movePos, resizeTo } from "../pure/layoutMove.js";

/**
 * /my の板（今日・レース）の PC 格子の並びと編集（ADR-0108 の追記 2026-12-17）。
 * PC（1200px 以上）で置き場（pc）を一度書いた板は格子: 並びは (y, x) の順で、⋯ の上へ・下へと ⠿ のキーは隣の部品と置き場を入れ替える。
 * 置き場の無い板と狭い幅は今までどおり（並びの順）。layout・keys・actions は呼び手の useIndicatorLayout・useLayoutActions の物、
 * sizingOf(card) は部品ごとの最小・既定・最大（列・段）
 */
export function useGridLayoutEdit({ layout, keys, actions, toastApi, t, boardRef, sizingOf }) {
  const wide = useWideScreen();
  // 初めて格子に入る時は、今の見た目の高さ（中身の高さ）を段に切り上げて始める（既定の段へ縮んで跳ばない、visual-designer P1）
  const [measured, setMeasured] = useState(null); // card → 段
  const resolve = (heights) => resolvePositions(layout.items, (card) => {
    const s = sizingOf(card);
    return heights?.[card] ? { ...s, defH: Math.max(s.minH, heights[card]) } : s;
  });
  const positions = resolve(measured);
  const placed = wide && layout.items.some((it) => posOf(it));
  const seq = placed ? drawOrder(positions).map((i) => keys[i]) : keys;
  const commit = (next) => {
    const result = layout.place(Object.fromEntries(next.map((p, i) => [keys[i], p])));
    if (result !== "placed") toastApi.showToast(t("myBoard.toast.saveFailed"), "error");
  };
  // 格子では2つの部品の左上を入れ替える（大きさは各自のまま。重なれば下へ押して上へ詰める）
  const reorder = (from, to) => {
    if (!placed) return actions.moveTo(from, to);
    const [a, b] = [keys.indexOf(from), keys.indexOf(to)];
    const swapped = positions.slice();
    swapped[b] = { ...positions[b], x: Math.min(positions[a].x, COLS - positions[b].w), y: positions[a].y };
    return commit(movePos(swapped, a, { x: positions[b].x, y: positions[b].y }));
  };
  // 格子になる前の板の今の見た目の高さ（段）。DOM の部品の高さを段に切り上げる
  const readHeights = () => {
    if (!boardRef.current) return null;
    const parts = [...boardRef.current.querySelectorAll("[data-part-key]")];
    return Object.fromEntries(parts.map((el) => [el.dataset.partKey, Math.ceil((el.offsetHeight + GAP_PX) / (ROW_PX + GAP_PX))]));
  };
  // ⋯ の幅±・高さ±（1列・1段ずつ。部品ごとの最小・最大で止まる）。格子になる前の最初の1回は今の高さを測って始める
  const resizeBy = (key, dw, dh) => {
    const base = placed ? positions : resolve(readHeights() ?? measured);
    const k = keys.indexOf(key);
    const p = base[k];
    commit(resizeTo(base, k, { w: p.w + dw, h: p.h + dh }, sizingOf(layout.items[k].card)));
  };
  const dragState = useDragOrder(seq, reorder, () =>
    toastApi.showToast(t("myBoard.toast.holdHint"), "success", { duration: 4000 }));
  const measure = () => {
    if (placed) return;
    const heights = readHeights();
    if (heights) setMeasured(heights);
  };
  // 格子になる前の PC でも ⋯ の大きさの札が今の高さを出せるよう、並びが変わったら測る
  useEffect(() => {
    if (!wide || placed) return undefined;
    const id = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(id);
  }, [wide, placed, layout.items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const grid = useGridDrag({ boardRef, keys, positions, limitsOf: (i) => sizingOf(layout.items[i].card), onCommit: commit, onPress: measure });
  return { seq, reorder, resizeBy, wide, positions, ...dragState, ...grid, gridOn: placed || Boolean(grid.gridDrag) };
}

/** 格子の置き場 → grid の位置 */
export const cellStyle = (p) => ({ gridColumn: `${p.x + 1} / span ${p.w}`, gridRow: `${p.y + 1} / span ${p.h}` });
/** 格子の部品の位置。動かす間、掴んだ部品は元のマスから手に付いて動き、ほかの部品は押された後の置き場（next）へ */
export const partCell = (positions, gridDrag, k, held) => {
  const moving = held && gridDrag.mode === "move";
  const style = cellStyle(!gridDrag || moving ? positions[k] : gridDrag.next[k]);
  return moving ? { ...style, transform: `translate(${gridDrag.dx}px, ${gridDrag.dy}px) scale(1.02)` } : style;
};
