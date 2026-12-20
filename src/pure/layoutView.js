/**
 * 部品の切り替えの選び（枠別・コース別の指標、オッズの券種、期別の推移の指標。design.md §6）。
 *
 * 保存は indicatorLayout.js と同じ版1のまま、item に任意の `view`（文字列1つ）を足す（ADR-0108。版を上げると古い版が編集を止める）。
 * 読むときは部品が知っている view だけを使い、知らない・壊れた値は既定にする（保存は書き換えない。読んで書き戻さない）。
 * 書くのは切り替えを押した時だけ。ほかの欄（card・span・indicators 等）はそのまま残す。
 */
import { itemKey, pruneItems } from "./indicatorLayout.js";

const VIEW_MAX = 32;
const isView = (v) => typeof v === "string" && v.length > 0 && v.length <= VIEW_MAX;

/** 描く選び。allowed（部品が知っている view の並び）に無い値は fallback */
export function viewOf(item, allowed, fallback) {
  return isView(item?.view) && allowed.includes(item.view) ? item.view : fallback;
}

/**
 * 選びを変える（鍵で指す）→ { items, result: "viewed"|"missing"|"invalid" }。
 * view が null なら既定に戻す（欄を消す）。文字列でない・空・長すぎる値は invalid で何も変えない
 */
export function setItemView(items, key, view, catalog, today) {
  const base = pruneItems(items ?? catalog.defaults, catalog, today);
  if (view !== null && !isView(view)) return { items: base, result: "invalid" };
  const at = base.findIndex((it) => itemKey(it, catalog) === key);
  if (at < 0) return { items: base, result: "missing" };
  const { view: _old, ...rest } = base[at];
  const next = view === null ? rest : { ...rest, view };
  return { items: base.map((it, i) => (i === at ? next : it)), result: "viewed" };
}
