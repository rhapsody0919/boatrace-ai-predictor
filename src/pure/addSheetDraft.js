/**
 * ＋パネルの板の下書き（足す予定 add・外す予定 removed・並べ替え order）。決定までは保存に書かない（MyAddSheet.jsx）。
 * 純粋な計算だけ（画面・保存を知らない）
 */
import { itemKey } from "./indicatorLayout.js";

/** 下書きの並びの要約「外す n・並べ替え」。何も変えていなければ "" */
export const draftSummary = (t, added, removed, reordered) =>
  [added > 0 && t("myBoard.add.board.addedN", { n: added }), removed > 0 && t("myBoard.add.board.removedN", { n: removed }), reordered && t("myBoard.add.board.reordered")]
    .filter(Boolean).join(t("myBoard.add.board.sep"));

/** 下書きを今の保存の並びに当てた形: seq（外す予定も含む並び）・kept（決定後に残る並び）・reordered・変えたか */
export function analyzeDraft(items, catalog, draft) {
  const live = items.map((it) => itemKey(it, catalog));
  const seq = [...draft.order.filter((k) => live.includes(k)), ...live.filter((k) => !draft.order.includes(k))];
  const kept = seq.filter((k) => !draft.removed.includes(k));
  const base = live.filter((k) => !draft.removed.includes(k));
  const reordered = kept.some((k, i) => k !== base[i]);
  return { live, seq, kept, base, reordered, changed: reordered || draft.add.length > 0 || draft.removed.some((k) => live.includes(k)) };
}
// add: 足す予定の item・stars: セットで選んだ主語の☆（{ kind: "racer"|"venue", id }）。どちらも決定まで保存に書かない
export const EMPTY_DRAFT = { order: [], removed: [], add: [], stars: [] };
