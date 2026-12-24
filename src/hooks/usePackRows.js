import { useLayoutEffect } from "react";

// 8px の行に部品を置く。部品の高さ（隙間 12px を足す）を行の数にして --my-pack に書く（MyDashboard.css の --packed が grid-row: span に使う）
const PACK_ROW_PX = 8;
const GAP_PX = 12;

/**
 * 保存の無い PC の板で、部品を中身の高さで積む（オーナー 2026-12-23「部品ごとに中身の高さで積む形（案A）にしてよい」。12/16 の「同じ行の高さをそろえる」は置き換え）。
 * 部品は高さを伸ばさず（align-self: start）、測った行の数だけ格子の行を占める。dense で、低い部品の下の空きへ次の部品が上がる。
 * 値は DOM に直に書く（部品の高さが変わるたび React を再描画しない）
 * boardKey: 板の要素が後から出る画面（/my のレースのタブは、レースを選ぶまで板が無い）が、板の出た時に変える値。deps に入れて測り直す
 */
export function usePackRows(boardRef, enabled, boardKey = null) {
  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!enabled || !board || typeof ResizeObserver === "undefined") return undefined;
    const apply = (el) => el.style.setProperty("--my-pack", String(Math.max(1, Math.ceil((el.getBoundingClientRect().height + GAP_PX) / PACK_ROW_PX))));
    const ro = new ResizeObserver((entries) => entries.forEach((entry) => apply(entry.target)));
    const watch = () => {
      for (const el of board.children) {
        if (el.classList.contains("my-part")) {
          apply(el);
          ro.observe(el);
        }
      }
    };
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(board, { childList: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
      for (const el of board.children) el.style.removeProperty("--my-pack");
    };
  }, [boardRef, enabled, boardKey]);
}
