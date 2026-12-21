/**
 * 部品を動かす・大きさを変える（PC の格子 12列×40px。ADR-0108 の追記 2026-12-17）。
 *
 * どちらも置き場の配列（layoutPos.js の resolvePositions の結果）を受け、新しい配列を返す。入力は変えない。
 * 動かした部品を先に置き、ぶつかる部品は下へ押し、最後に上へ詰める（Datadog と同じ上へ詰める形）。
 * 保存はしない（呼び手が離した時だけ setPositions で書く）
 */
import { COLS, H_MIN, H_MAX, compact, overlaps } from "./layoutPos.js";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** i 番を target の位置に固定して置き、ほかを (y, x) の順にぶつからない所まで下げ、上へ詰める */
function settle(positions, i, target) {
  const placed = [target];
  const out = positions.slice();
  out[i] = target;
  const rest = positions.map((p, k) => k).filter((k) => k !== i)
    .sort((a, b) => positions[a].y - positions[b].y || positions[a].x - positions[b].x || a - b);
  for (const k of rest) {
    const p = { ...positions[k] };
    while (placed.some((q) => overlaps(p, q))) p.y += 1;
    placed.push(p);
    out[k] = p;
  }
  return compact(out);
}

/** i 番を (x, y) へ動かす。幅は変えず、格子の外は内へ寄せる */
export function moveTo(positions, i, { x, y }) {
  const p = positions[i];
  if (!p || !Number.isInteger(x) || !Number.isInteger(y)) return positions;
  return settle(positions, i, { ...p, x: clamp(x, 0, COLS - p.w), y: Math.max(0, y) });
}

/** i 番の大きさを (w, h) にする。左上は動かさない。limits は { minW, minH, maxW, maxH }（無ければ格子の範囲） */
export function resizeTo(positions, i, { w, h }, limits = {}) {
  const p = positions[i];
  if (!p || !Number.isInteger(w) || !Number.isInteger(h)) return positions;
  const maxW = Math.min(limits.maxW ?? COLS, COLS - p.x);
  const nw = clamp(w, Math.min(limits.minW ?? 1, maxW), maxW);
  const nh = clamp(h, limits.minH ?? H_MIN, limits.maxH ?? H_MAX);
  return settle(positions, i, { ...p, w: nw, h: nh });
}
