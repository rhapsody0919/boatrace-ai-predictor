import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { writeLayout } from "../../hooks/useIndicatorLayout.js";
import { ENTRY_ROW_GROUPS, ENTRY_ROW_KEYS, resetEntryRows, selectedRowKeys, setEntryRow } from "../../pure/myEntryRows.js";
import { MY_RACE_CATALOG, MY_RACE_SCENE } from "../../pure/myRaceParts.js";
import "./MyAddSheet.css";
import "./MyEntryTable.css";

/**
 * /my の出走表の「行を選ぶ」の板（my-entry-rows/proposal.md §1-4・§7、オーナー 2026-12-15「推奨どおりで良い」）。
 * 殻は「部品を足す」の板（MyAddSheet.css）と同じ: スマホは下から、768px 以上は右から 420px。暗幕は透明にして表を見せる。
 * チェックは押した瞬間に保存して表へ効く（「保存」のボタンは置かない）。最後の1行は外せず、一言を出す。
 * 「全部の行に戻す」は選びを消す（＝レース詳細と同じ全部の行）
 */

/** 見せている行の数 → { shown, total }。全部の行のときは shown === total */
function entryRowCount(item) {
  const keys = selectedRowKeys(item);
  return { shown: keys === null ? ENTRY_ROW_KEYS.length : keys.size, total: ENTRY_ROW_KEYS.length };
}

// 保存の結果 → 板の一言（変わった時は何も出さない）
const NOTICE = { last: "myBoard.raceBody.entry.rows.last", save_failed: "myBoard.raceBody.entry.rows.failed",
  storage_full: "myBoard.raceBody.entry.rows.failed", locked: "myBoard.raceBody.entry.rows.locked" };

/** 開くと ✕ へ、Esc で閉じ、閉じたら開いたボタンへ戻す。開いている間は背後のページを動かさない（MyAddSheet と同じ） */
function useSheetFocus(closeRef, onCloseRef) {
  useEffect(() => {
    const opener = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- 開いた時に1回だけ（onClose は ref で最新を読む）
}

/** 部品の見出しの右の「行を選ぶ」（.my-part__more の形）と、その板。枠（MyPartFrame の headExtra）に渡す */
export function MyEntryRowsButton({ item }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="my-part__more my-entry-rows__open" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {t("myBoard.raceBody.entry.rows.open")}
      </button>
      {open && <MyEntryRowSheet item={item} onClose={() => setOpen(false)} />}
    </>
  );
}

export default function MyEntryRowSheet({ item, onClose }) {
  const { t } = useTranslation();
  const [notice, setNotice] = useState(null);
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useSheetFocus(closeRef, onCloseRef);

  const keys = selectedRowKeys(item);
  const { shown, total } = entryRowCount(item);
  const save = (op) => setNotice(NOTICE[writeLayout(MY_RACE_SCENE, MY_RACE_CATALOG, op)] ?? null);
  const toggle = (key, on) => save((raw, today) => setEntryRow(raw, key, on, MY_RACE_CATALOG, today));
  const reset = () => save((raw, today) => resetEntryRows(raw, MY_RACE_CATALOG, today));

  return (
    <>
      <div className="my-add-sheet__dim my-entry-rows__dim" onClick={onClose} aria-hidden="true" />
      <div className="my-add-sheet my-entry-rows" role="dialog" aria-modal="true" aria-labelledby="my-entry-rows-title">
        <div className="my-add-sheet__head">
          <h3 id="my-entry-rows-title">{t("myBoard.raceBody.entry.rows.title", { shown, total })}</h3>
          <button type="button" ref={closeRef} className="my-add-sheet__close" aria-label={t("myBoard.add.close")} onClick={onClose}>✕</button>
        </div>
        {keys !== null && (
          <button type="button" className="my-add-sheet__back" onClick={reset}>{t("myBoard.raceBody.entry.rows.reset")}</button>
        )}
        {notice && <p className="my-add-sheet__hint" role="status">{t(notice)}</p>}
        {ENTRY_ROW_GROUPS.map((g) => (
          <section key={g.id}>
            <h4 className="my-add-sheet__group">{t(`myBoard.raceBody.entry.rows.group.${g.id}`)}</h4>
            {g.rows.map((key) => {
              const on = keys === null || keys.has(key);
              return (
                <label key={key} className="my-entry-rows__row">
                  <input type="checkbox" checked={on} onChange={(e) => toggle(key, e.target.checked)} />
                  <span>{t(`myBoard.raceBody.entry.rows.row.${key}`)}</span>
                </label>
              );
            })}
          </section>
        ))}
      </div>
    </>
  );
}
