/**
 * 格子の px とマスを行き来する（PC の 12列×1段 40px。ADR-0108 の追記 2026-12-17）。
 *
 * ドラッグの間、手の動き（px）を置き場のマス（列・段）に直す。マスの境では、前のマスから 3/4 マス動くまで変えない（遊び）。
 * 境の上で落ちる先が行き来して、押される部品が震えるのを防ぐ（visual-designer 2026-12-17 の P1）。
 * 画面を読まない（幅は呼び手が測って渡す）。時計を読まない
 */
import { COLS, ROW_PX } from "./layoutPos.js";

export const GAP_PX = 12;
/** 押してからこれより動くまでドラッグを始めない（「詳しく →」「⋯」を押したつもりの取り違えを防ぐ。目安・根拠なし） */
export const DRAG_START_PX = 6;
const STICK = 0.75;

/** 格子の幅（px）→ 1列の幅と、1マス進む px */
export function gridMetrics(widthPx, gapPx = GAP_PX) {
  const colW = Math.max(0, (widthPx - gapPx * (COLS - 1)) / COLS);
  return { colW, stepX: colW + gapPx, stepY: ROW_PX + gapPx, gapPx };
}

/** 押してから動いた px が、ドラッグを始める距離を超えたか */
export function pastDragStart(dx, dy) {
  return Math.hypot(dx, dy) > DRAG_START_PX;
}

/** raw（小数のマス）を整数に。前の値 prev から STICK マス動くまでは prev のまま */
function stick(raw, prev) {
  if (Number.isInteger(prev) && Math.abs(raw - prev) < STICK) return prev;
  return Math.round(raw);
}

/** 動かす: 始めの置き場 start と手の動き（px）→ 落ちる先の { x, y }。格子の外へ寄せるのは moveTo に任せる */
export function snapMove(start, dx, dy, m, prev) {
  return {
    x: stick(start.x + dx / m.stepX, prev?.x),
    y: Math.max(0, stick(start.y + dy / m.stepY, prev?.y)),
  };
}

/** 大きさを変える: 始めの大きさ start と手の動き（px）→ { w, h }。範囲で止めるのは resizeTo に任せる */
export function snapResize(start, dx, dy, m, prev) {
  return {
    w: Math.max(1, stick(start.w + dx / m.stepX, prev?.w)),
    h: Math.max(1, stick(start.h + dy / m.stepY, prev?.h)),
  };
}

/** 置き場 → 格子の中の px の箱（落ちる先の塗った面を描く） */
export function pxBox(pos, m) {
  return {
    left: pos.x * m.stepX,
    top: pos.y * m.stepY,
    width: pos.w * m.stepX - m.gapPx,
    height: pos.h * m.stepY - m.gapPx,
  };
}
