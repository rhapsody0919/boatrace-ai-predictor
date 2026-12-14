import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

/**
 * /my の部品の枠（docs/design/my-dashboard/screens.md §2・§3）。題（副題は題の下の行）・「詳しく →」・「⋯」（上へ・下へ・外す）・本体。
 * 持ち手 ⠿ のドラッグとキーは呼び手（MyDashboard）が持ち、gripProps で受ける。
 * editable が false（新しい版・壊れた保存）の時は ⠿ と ⋯ を出さない（ADR-0108 決定2: 編集させない）
 */
export default function MyPartFrame({
  partKey, name, sub, detailTo, onDetail, editable, canUp, canDown, onUp, onDown, onRemove,
  lifted, grabbed, gripProps, removeLabel, children,
}) {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (e) => {
      if (e.type === "keydown" ? e.key === "Escape" : !menuRef.current?.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menuOpen]);

  const pick = (fn) => () => {
    setMenuOpen(false);
    fn();
  };

  return (
    <section className={`my-part${lifted ? " my-part--lifted" : ""}`} data-part-key={partKey} aria-label={name}>
      <div className="my-part__head">
        {editable && (
          <button type="button" className="my-part__grip" aria-label={t("myBoard.grip", { name })}
            aria-pressed={grabbed} {...gripProps}>⠿</button>
        )}
        <div className="my-part__title">
          <h2>{name}</h2>
          {sub && <div className="my-part__sub">{sub}</div>}
        </div>
        {detailTo && (
          <Link className="my-part__more" to={detailTo} onClick={onDetail}>
            {t("myBoard.more")}
          </Link>
        )}
        {editable && (
          <div className="my-part__menu-wrap" ref={menuRef}>
            <button type="button" className="my-part__menu-btn" aria-haspopup="menu" aria-expanded={menuOpen}
              aria-label={t("myBoard.menu", { name })} onClick={() => setMenuOpen((v) => !v)}>⋯</button>
            {menuOpen && (
              <div className="my-part__menu" role="menu">
                <button type="button" role="menuitem" disabled={!canUp} onClick={pick(onUp)}>{t("myBoard.menuUp")}</button>
                <button type="button" role="menuitem" disabled={!canDown} onClick={pick(onDown)}>{t("myBoard.menuDown")}</button>
                <button type="button" role="menuitem" className="my-part__remove" onClick={pick(onRemove)}>
                  {removeLabel ?? t("myBoard.menuRemove")}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="my-part__body">{children}</div>
    </section>
  );
}
