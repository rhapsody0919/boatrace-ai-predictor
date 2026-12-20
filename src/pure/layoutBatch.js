/**
 * ＋パネルの「決定」（design.md §3、my-parts-expand-2026-12-17）。板の中の下書き（外す鍵・足す item）を1回で並びに当てる。
 *
 * 読み直した生の items に当てるので、別のタブの書き込みを消さない。外す → 足すの順で当て、足す物は並びの末へ下書きの順に入る。
 * 知らない card と描かない物は残す（pruneItems と同じ）。同じ部品と主語が既にある足す物は飛ばす（exists と同じ）。
 * → { items, result: "batched"（1つ以上変わった）|"unchanged"（何も変わらない）|"invalid"（足す物に知らない・壊れた部品） }
 */
import { addItem, pruneItems, removeItem } from "./indicatorLayout.js";

export function applyBatch(items, { remove = [], add = [] }, catalog, today) {
  const base = pruneItems(items ?? catalog.defaults, catalog, today);
  if (add.some((it) => !catalog.isKnown(it.card) || !catalog.isValid(it))) return { items: base, result: "invalid" };
  let next = base;
  let changed = 0;
  for (const key of remove) {
    const r = removeItem(next, key, catalog, today);
    if (r.result === "removed") changed += 1;
    next = r.items;
  }
  for (const item of add) {
    const r = addItem(next, item, catalog, today);
    if (r.result === "added") changed += 1;
    next = r.items;
  }
  return { items: next, result: changed > 0 ? "batched" : "unchanged" };
}
