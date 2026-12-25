// i18n-allow-file: AI予想の節（ja だけ）の畳みのボタン
/**
 * トップのスマホ（1199px 以下）で、AI予想の節のカードの中身を畳む（オーナー 2026-12-25、案A）。
 * 中身は閉じていても DOM に在る（hidden。取得もリンクも開く前から変わらない）。
 */
import { useId, useState } from "react";
import { flushSync } from "react-dom";

/** on が偽（PC・/today・/my）なら畳まない */
export function useMobileFold(on) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return { on, open: !on || open, id, toggle: () => setOpen((v) => !v) };
}

/** 閉じると上の中身が消えてボタンが画面の上へ飛ぶので、押した位置に残るように送り直す */
export function MobileFoldButton({ fold, label, name }) {
  if (!fold.on) return null;
  const onClick = (e) => {
    const button = e.currentTarget;
    const before = button.getBoundingClientRect().top;
    flushSync(fold.toggle);
    if (fold.open) window.scrollBy({ top: button.getBoundingClientRect().top - before, behavior: "instant" });
  };
  return (
    <button
      type="button"
      className="outer-alert__toggle"
      aria-expanded={fold.open}
      aria-controls={fold.id}
      aria-label={`${name}: ${fold.open ? "閉じる" : label}`}
      onClick={onClick}
    >
      {fold.open ? "閉じる ▲" : `${label} ▼`}
    </button>
  );
}
