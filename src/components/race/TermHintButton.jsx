import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { computePopoverPosition } from "./termHintPosition.js";
import TermHintPopoverBody from "./TermHintPopoverBody.jsx";
import "./TermHintButton.css";

// values: 説明文の差し込み（例: 平均ST（公式）の期間 {{from}}〜{{to}}、BOA-815）
// period: 吹き出しの頭に「集計期間: …」の1行で出す日付の範囲・除いた物（訳した文字列。省けば出さない）
export default function TermHintButton({
  termKey,
  values = undefined,
  period = undefined,
}) {
  const { t, i18n } = useTranslation();
  const [position, setPosition] = useState(null);
  const buttonRef = useRef(null);
  const popoverRef = useRef(null);

  useEffect(() => {
    if (!position) return undefined;
    const handlePointerDown = (event) => {
      if (
        buttonRef.current?.contains(event.target) ||
        popoverRef.current?.contains(event.target)
      ) {
        return;
      }
      setPosition(null);
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [position]);

  // 説明文は locales の termHints.* に4言語で置く（BOA-592）。キーが無い用語は ? を出さない
  const hintKey = `termHints.${termKey}`;
  // i18n の初期化の外（検査の静的な描画で react-i18next の既定を使うとき）は exists が無いので、出さない
  if (typeof i18n?.exists !== "function" || !i18n.exists(hintKey)) return null;
  const explanation = t(hintKey, values);

  const handleToggle = (event) => {
    event.stopPropagation();
    if (position) {
      setPosition(null);
      return;
    }
    setPosition(computePopoverPosition(event.currentTarget.getBoundingClientRect()));
  };

  return (
    <span className="term-hint" ref={buttonRef}>
      <button
        type="button"
        className="term-hint__button"
        onClick={handleToggle}
        aria-label={t("termHintLabel")}
        aria-expanded={Boolean(position)}
      >
        ?
      </button>
      {position &&
        createPortal(
          <span
            ref={popoverRef}
            className="term-hint__popover"
            style={{
              top: position.top,
              bottom: position.bottom,
              left: position.left,
              width: position.width,
              maxHeight: position.maxHeight,
            }}
          >
            <TermHintPopoverBody
              explanation={explanation}
              period={period}
              periodLabel={t("termHintPeriodLabel")}
            />
          </span>,
          document.body,
        )}
    </span>
  );
}
