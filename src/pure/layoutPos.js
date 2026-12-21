/**
 * 部品の置き場（PC の格子の x・y・幅・高さ。ADR-0108 の追記 2026-12-17、オーナー「Datadog と同じ、好きな位置に置ける形」）。
 *
 * 置き場は item の任意の欄 `pc: { v, x, y, w, h }`。格子は 12列×1段 40px。本文の version は上げない（古い版は pc を読まない）。
 * - 読む時は書き戻さない。pc の無い・壊れた item は、items の順と span・rows（layoutSize.js）から置き場を計算する
 * - 計算は「段ごとに左から詰め、段の右に空きを残さない」→「上へ詰め、重なりは下へずらす」
 * - 書くのは動かす・大きさを変えた時だけ（setPositions）。ほかの欄（card・params・span・rows）は残す
 * - 時計・乱数・画面の大きさを読まない（px は呼び手が掛ける）
 */
import { itemKey, pruneItems } from "./indicatorLayout.js";
import { sizeOf } from "./layoutSize.js";

export const POS_VERSION = 1;
export const COLS = 12;
export const ROW_PX = 40;
export const H_MIN = 2;
export const H_MAX = 16;
/** span（1=1/3・2=1/2・3=2/3・4=全幅）→ 12列での幅。span が無ければ 1/2 */
export const SPAN_W = Object.freeze({ 1: 4, 2: 6, 3: 8, 4: 12 });
export const DEFAULT_W = 6;
/** 高さを決めていない部品の既定の段（目安・根拠なし。部品ごとの既定は sizing で渡す） */
export const DEFAULT_H = 8;
// 案1.5 の格子（1段 160px・隙間 12px）の段 rows → 40px の段 h（同じ高さに近い数）
const OLD_ROW_PX = 160;
const GAP_PX = 12;

const isInt = (v) => Number.isInteger(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** 案1.5 の段 rows（1〜4）を 40px の段にする */
export function rowsToH(rows) {
  return clamp(Math.round((rows * OLD_ROW_PX + rows * GAP_PX) / (ROW_PX + GAP_PX)), H_MIN, H_MAX);
}

/** 保存の欄 pc の置き場。無い・壊れた・形の版が違う時は null */
export function posOf(item) {
  const pc = item?.pc;
  if (pc === null || typeof pc !== "object" || Array.isArray(pc) || pc.v !== POS_VERSION) return null;
  const { x, y, w, h } = pc;
  if (![x, y, w, h].every(isInt)) return null;
  if (x < 0 || y < 0 || w < 1 || x + w > COLS || h < H_MIN || h > H_MAX) return null;
  return { x, y, w, h };
}

/** 自分より新しい形の置き場を持つ item が有るか（有ればドラッグだけを止める。足す・外すは止めない） */
export function hasNewerPos(items) {
  return (items ?? []).some((it) => isInt(it?.pc?.v) && it.pc.v > POS_VERSION);
}

/** 部品ごとの最小と既定（sizing(card) → { minW?, minH?, defW?, defH? }）。無ければ 1列・H_MIN・DEFAULT_W・DEFAULT_H（defW は span の無い item の幅） */
function limitsOf(item, sizing) {
  const s = sizing?.(item.card) ?? {};
  return {
    minW: clamp(s.minW ?? 1, 1, COLS),
    minH: clamp(s.minH ?? H_MIN, H_MIN, H_MAX),
    defH: clamp(s.defH ?? DEFAULT_H, H_MIN, H_MAX),
    defW: clamp(s.defW ?? DEFAULT_W, 1, COLS),
  };
}

/** pc の無い item の大きさ（span・rows から。無い値は既定） */
function seedSize(item, lim) {
  const { span, rows } = sizeOf(item);
  return {
    w: Math.max(lim.minW, span ? SPAN_W[span] : lim.defW),
    h: Math.max(lim.minH, rows ? rowsToH(rows) : lim.defH),
  };
}

/** 段ごとに左から詰める（入らなければ次の段。段の最後の部品は右端まで伸ばし、段の中の高さは一番高い物にそろえる） */
function shelfPack(sizes, top) {
  const out = [];
  let row = [];
  let y = top;
  const close = () => {
    if (row.length === 0) return;
    const last = row[row.length - 1];
    last.w = COLS - last.x;
    const h = Math.max(...row.map((r) => r.h));
    for (const r of row) r.h = h;
    y += h;
    row = [];
  };
  for (const { w, h } of sizes) {
    const x = row.length ? row[row.length - 1].x + row[row.length - 1].w : 0;
    if (x + w > COLS) close();
    const nx = row.length ? row[row.length - 1].x + row[row.length - 1].w : 0;
    const p = { x: nx, y, w, h };
    row.push(p);
    out.push(p);
  }
  close();
  return out;
}

/** 2つの置き場が重なるか */
export const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** 上へ詰める。(y, x, 元の順) の順に、上の部品に当たるまで上げ、重なれば下へずらす。入力は変えない */
export function compact(positions) {
  const order = positions.map((p, i) => i).sort((a, b) =>
    positions[a].y - positions[b].y || positions[a].x - positions[b].x || a - b);
  const placed = [];
  const out = new Array(positions.length);
  for (const i of order) {
    const p = { ...positions[i] };
    while (p.y > 0 && !placed.some((q) => overlaps({ ...p, y: p.y - 1 }, q))) p.y -= 1;
    while (placed.some((q) => overlaps(p, q))) p.y += 1;
    placed.push(p);
    out[i] = p;
  }
  return out;
}

/**
 * 描く置き場（items と同じ順の { x, y, w, h } の配列）。items は描く物（normalizeLayout の後）。
 * 有効な pc はそのまま（最小より細い・低い物は広げ、はみ出す時は左へ寄せる）、無い物は既にある部品の下に段で詰め、最後に上へ詰める
 */
export function resolvePositions(items, sizing) {
  const lims = items.map((it) => limitsOf(it, sizing));
  const fixed = items.map((it, i) => {
    const p = posOf(it);
    if (!p) return null;
    const w = Math.max(p.w, lims[i].minW);
    return { x: Math.min(p.x, COLS - w), y: p.y, w, h: Math.max(p.h, lims[i].minH) };
  });
  const bottom = Math.max(0, ...fixed.filter(Boolean).map((p) => p.y + p.h));
  const loose = items.map((it, i) => (fixed[i] ? null : i)).filter((i) => i !== null);
  const seeded = shelfPack(loose.map((i) => seedSize(items[i], lims[i])), bottom);
  const all = fixed.slice();
  loose.forEach((i, k) => { all[i] = seeded[k]; });
  return compact(all);
}

/** 画面の並び（DOM・Tab の順）: (y, x) の順の添字 */
export function drawOrder(positions) {
  return positions.map((p, i) => i).sort((a, b) => positions[a].y - positions[b].y || positions[a].x - positions[b].x || a - b);
}

/**
 * 置き場を書く（鍵 → { x, y, w, h }）→ { items, result: "placed"|"invalid" }。
 * 渡した鍵の item だけ pc を書き換え、ほかの欄と並びは残す。範囲の外・知らない鍵が1つでもあれば invalid で何も変えない
 */
export function setPositions(items, byKey, catalog, today) {
  const base = pruneItems(items ?? catalog.defaults, catalog, today);
  const entries = Object.entries(byKey ?? {});
  const keys = new Set(base.map((it) => itemKey(it, catalog)));
  const ok = entries.length > 0 && entries.every(([k, p]) => keys.has(k) && posOf({ pc: { v: POS_VERSION, ...p } }));
  if (!ok) return { items: base, result: "invalid" };
  const map = new Map(entries);
  return {
    items: base.map((it) => {
      const p = map.get(itemKey(it, catalog));
      return p ? { ...it, pc: { v: POS_VERSION, x: p.x, y: p.y, w: p.w, h: p.h } } : it;
    }),
    result: "placed",
  };
}
