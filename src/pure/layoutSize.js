/**
 * 部品の大きさ（PC の格子で、幅 span × 高さ rows 段。オーナー 2026-12-16 案1.5）。
 *
 * 保存は indicatorLayout.js と同じ版1のまま、item に任意の `span`（1〜4）・`rows`（1〜4）を足す。
 * span は格子（内部6列）での幅の選び: 1=1/3・2=1/2・3=2/3・4=全幅（格子の列数は 2・3・4・6）。無い値の既定は 1/2（今の2列）。
 * 古い版は読まない欄なので消さずに残す（版を上げると古い版が保存を「新しい」と読んで編集を止める）。
 * 無い・範囲の外・整数でない値は「既定の大きさ」として読み、保存は書き換えない（ADR-0108 決定2: 読んで書き戻さない）。
 * 書くのは大きさを変える操作の時だけ。ほかの欄（card・params）はそのまま残す。
 */
import { itemKey, pruneItems } from "./indicatorLayout.js";

export const SPAN_MAX = 4;
/** span の値 → 内部6列での列数（既定＝無い値は 1/2 の3列） */
export const SPAN_TRACKS = Object.freeze({ 1: 2, 2: 3, 3: 4, 4: 6 });
export const DEFAULT_TRACKS = 3;
export const ROWS_MAX = 4;

const inRange = (v, max) => Number.isInteger(v) && v >= 1 && v <= max;

/** 描く大きさ。値が無い・壊れている欄は null（呼び手が既定の大きさにする） */
export function sizeOf(item) {
  return {
    span: inRange(item?.span, SPAN_MAX) ? item.span : null,
    rows: inRange(item?.rows, ROWS_MAX) ? item.rows : null,
  };
}

/**
 * 大きさを変える（鍵で指す）→ { items, result: "sized"|"missing"|"invalid" }。
 * size は { span?, rows? }。渡した欄だけ変え、null は「既定に戻す」（欄を消す）。範囲の外は invalid で何も変えない
 */
export function setItemSize(items, key, size, catalog, today) {
  const wanted = Object.entries(size ?? {}).filter(([k]) => k === "span" || k === "rows");
  const bad = wanted.some(([k, v]) => v !== null && !inRange(v, k === "span" ? SPAN_MAX : ROWS_MAX));
  const base = pruneItems(items ?? catalog.defaults, catalog, today);
  if (bad || wanted.length === 0) return { items: base, result: "invalid" };
  const at = base.findIndex((it) => itemKey(it, catalog) === key);
  if (at < 0) return { items: base, result: "missing" };
  const next = { ...base[at] };
  for (const [k, v] of wanted) {
    if (v === null) delete next[k];
    else next[k] = v;
  }
  return { items: base.map((it, i) => (i === at ? next : it)), result: "sized" };
}
