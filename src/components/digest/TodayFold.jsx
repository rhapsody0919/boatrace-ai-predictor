/**
 * /today の畳み（残り N件）。PC で2列以上に並ぶときだけ、開いた一覧をカードの中で縦に送る（オーナー 2026-12-17
 * 「PCで折りたたみを開いたら、そのカードだけ伸びてUIUXが悪い」。案 a）。1列（スマホ・2列にならない幅）は今の開き方のまま。
 * 高さは隣のカードにそろえる（grid の stretch と flex。決まった値で止めない）。CSS は TodayFold.css
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useMinWidth } from "../../hooks/useMinWidth";
import "./TodayFold.css";

/** 箱の下にまだ見えていない行の数（0 なら送り切り） */
function countBelow(box) {
  const edge = box.getBoundingClientRect().bottom;
  return [...box.querySelectorAll("li")].filter((li) => li.getBoundingClientRect().top >= edge - 1).length;
}

/**
 * @param {object} p
 * @param {number} p.minWidth 2列以上に並ぶ幅（px）。外枠・新人は 1200、イン崩れの3列は 1280
 * @param {string} p.className 親の畳みのクラス（見た目は親の CSS）
 * @param {string} [p.summaryClassName]
 * @param {import("react").ReactNode} p.label 閉じているときの見出し（「残り 55件」）
 * @param {string} p.ariaLabel 送る箱の名前
 */
export default function TodayFold({ minWidth, className, summaryClassName, label, ariaLabel, children }) {
  const scroll = useMinWidth(minWidth);
  const detailsRef = useRef(null);
  const boxRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [below, setBelow] = useState(0);
  const measure = useCallback(() => {
    if (boxRef.current) setBelow(countBelow(boxRef.current));
  }, []);
  useEffect(() => {
    if (!open || !scroll) return undefined;
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open, scroll, measure]);
  const close = () => {
    detailsRef.current.open = false;
    detailsRef.current.querySelector("summary").focus();
  };
  return (
    <details
      ref={detailsRef}
      className={`${className}${scroll ? " today-fold today-fold--scroll" : ""}`}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className={summaryClassName}>{label}</summary>
      {scroll ? (
        <>
          {/* 送れる箱。キーボードでも送れるよう tabIndex を付ける */}
          <div
            ref={boxRef}
            className={`today-fold__box${below === 0 ? " today-fold__box--end" : ""}`}
            tabIndex={0}
            role="region"
            aria-label={ariaLabel}
            onScroll={measure}
          >
            {children}
          </div>
          <p className="today-fold__hint" aria-hidden={below === 0}>
            {below > 0 ? `下へ送ると、あと ${below}件` : "ここまでです"}
          </p>
          <button type="button" className="today-fold__close" onClick={close}>
            閉じる ▲
          </button>
        </>
      ) : (
        children
      )}
    </details>
  );
}
