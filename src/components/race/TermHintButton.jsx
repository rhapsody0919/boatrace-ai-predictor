import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { computePopoverPosition, WIDE_POPOVER_WIDTH, WIDE_POPOVER_MIN_VIEWPORT } from "./termHintPosition.js";
import TermHintPopoverBody from "./TermHintPopoverBody.jsx";
import { TERM_MEANING_OF } from "../../constants/termMeanings.js";
import "./TermHintButton.css";

// 外を押す・別の「?」へフォーカスが移る・Esc で閉じる
function useCloseOnOutside(position, setPosition, buttonRef, popoverRef) {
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
    // Esc で閉じ、押した「?」へ戻す（キーボードで開いた人が閉じる手段が無かった）
    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;
      setPosition(null);
      buttonRef.current?.querySelector("button")?.focus();
    };
    // キーボードで別の「?」へ移ったら閉じる（mousedown だけだと2枚が重なった。visual-designer 11/30）
    const handleFocusIn = (event) => handlePointerDown(event);
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("focusin", handleFocusIn);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("focusin", handleFocusIn);
    };
  }, [position, setPosition, buttonRef, popoverRef]);
}

// 開いた直後に中身の高さを測り、開く向きを選び直す（1回だけ。anchor を消して2回目を止める）
function useFitToContent(position, setPosition, popoverRef) {
  useLayoutEffect(() => {
    const node = popoverRef.current;
    if (!position?.anchor || !node) return;
    const { rect, preferUp } = position.anchor;
    const measure = () => node.scrollHeight + node.offsetHeight - node.clientHeight;
    const fitted = computePopoverPosition(rect, { preferUp, contentHeight: measure() });
    if (!fitted.scrolls || window.innerWidth < WIDE_POPOVER_MIN_VIEWPORT) {
      setPosition(fitted);
      return;
    }
    // 入らない長い説明は、PC で幅を広げて測り直す（描く前に幅だけ当てて測り、元に戻す）
    const { width, maxHeight } = node.style;
    Object.assign(node.style, { width: `${WIDE_POPOVER_WIDTH}px`, maxHeight: "none" });
    const wideHeight = measure();
    Object.assign(node.style, { width, maxHeight });
    setPosition(computePopoverPosition(rect, { preferUp, contentHeight: wideHeight, maxWidth: WIDE_POPOVER_WIDTH }));
  }, [position, setPosition, popoverRef]);
}

// マウスを離してから閉じるまでの猶予。「?」から吹き出しへ動く間に閉じない
const HOVER_CLOSE_DELAY_MS = 150;
// 重ねてから開くまでの待ち。表をなぞって読むときに、通りすがりの「?」が開いてちらつかない（目安、根拠なし。ファン評価 P2）
const HOVER_OPEN_DELAY_MS = 250;

// 開き方。マウスを重ねて開いたとき（hover）は離れると閉じ、押した・キーボードで開いたとき（pinned）は
// 押すか外を押すか Esc まで開いたまま。タッチ・ペンは hover が無いので今までどおり押して開く（オーナー 2026-12-03）
function useHintOpening(position, setPosition, buttonRef) {
  const pinned = useRef(false);
  const closeTimer = useRef(null);
  const cancelClose = useCallback(() => clearTimeout(closeTimer.current), []);
  useEffect(() => {
    if (!position) pinned.current = false;
  }, [position]);
  useEffect(() => cancelClose, [cancelClose]);

  const openFrom = (button) => {
    // 表の列見出し・見出しの「?」は、説明している表や図が下にあるので、上に余裕があれば上へ開く
    // （下へ開くと、読みたい1行目を覆った。visual-designer 11/30）
    const preferUp = Boolean(button.closest("thead, h2, h3, h4"));
    const rect = button.getBoundingClientRect();
    setPosition({ ...computePopoverPosition(rect, { preferUp }), anchor: { rect, preferUp } });
  };

  const handleToggle = (event) => {
    event.stopPropagation();
    cancelClose();
    // マウスを重ねて開いた吹き出しを押したら、閉じずに開いたままにする（離しても閉じない）
    if (position && !pinned.current) {
      pinned.current = true;
      return;
    }
    if (position) {
      setPosition(null);
      return;
    }
    pinned.current = true;
    openFrom(event.currentTarget);
  };

  // マウスだけ（hover ができる端末）。タッチ・ペンは押して開く
  const handleHoverEnter = (event) => {
    if (event.pointerType !== "mouse") return;
    cancelClose();
    if (position) return;
    closeTimer.current = setTimeout(
      () => openFrom(buttonRef.current.querySelector("button")),
      HOVER_OPEN_DELAY_MS,
    );
  };
  const handleHoverLeave = (event) => {
    if (event.pointerType !== "mouse" || pinned.current) return;
    cancelClose();
    closeTimer.current = setTimeout(() => setPosition(null), HOVER_CLOSE_DELAY_MS);
  };
  return { handleToggle, handleHoverEnter, handleHoverLeave };
}

// 説明の段。画面が組んで渡した物を先に使い、無ければ訳の termHints.* を引く（無ければ undefined）。
// 段に分けた説明は { reading, verified } の形で置ける（文字列なら今までどおり1つの説明）
function explanationOf({ t, i18n, hintKey, values, givenExplanation }) {
  if (givenExplanation !== undefined) return givenExplanation;
  return i18n.exists(hintKey) ? t(hintKey, { ...values, returnObjects: true }) : undefined;
}

// values: 説明文の差し込み（例: 平均ST（公式）の期間 {{from}}〜{{to}}、BOA-815）
// period: 吹き出しの頭に「集計期間: …」の1行で出す日付の範囲・除いた物（訳した文字列。省けば出さない）
// explanation: 説明を画面の側で組んで渡す（訳した文字列か { reading, verified }）。状態で文が変わる注記を「?」へ移すとき用
//   （今節タブの注記、indicator-parts/plan.md §14）。渡せば termHints.* は引かない
export default function TermHintButton({
  termKey,
  values = undefined,
  period = undefined,
  explanation: givenExplanation = undefined,
}) {
  const { t, i18n } = useTranslation();
  const [position, setPosition] = useState(null);
  const buttonRef = useRef(null);
  const popoverRef = useRef(null);
  // 吹き出しの id。ボタンの aria-controls で結び、読み上げで開いた物が何かを伝える
  const popoverId = useId();

  useCloseOnOutside(position, setPosition, buttonRef, popoverRef);
  useFitToContent(position, setPosition, popoverRef);
  const { handleToggle, handleHoverEnter, handleHoverLeave } = useHintOpening(position, setPosition, buttonRef);

  // 説明文は locales の termHints.* に4言語で置く（BOA-592）。説明も意味も無い用語は ? を出さない
  const hintKey = `termHints.${termKey}`;
  // i18n の初期化の外（検査の静的な描画で react-i18next の既定を使うとき）は exists が無いので、出さない
  if (typeof i18n?.exists !== "function") return null;
  const meaningKey = TERM_MEANING_OF[termKey]
    ? `termMeanings.${TERM_MEANING_OF[termKey]}`
    : null;
  const meaning =
    meaningKey && i18n.exists(meaningKey)
      ? t(meaningKey, { returnObjects: true })
      : undefined;
  const explanation = explanationOf({ t, i18n, hintKey, values, givenExplanation });
  // 見出し・注記の語の「?」は意味の段だけで出す（termHints が無くてよい。hints-rule-proposal.md §4、オーナー 2026-12-03）
  if (explanation === undefined && !meaning) return null;

  return (
    <span
      className="term-hint"
      ref={buttonRef}
      onPointerEnter={handleHoverEnter}
      onPointerLeave={handleHoverLeave}
    >
      <button
        type="button"
        className="term-hint__button"
        onClick={handleToggle}
        aria-label={t("termHintLabel")}
        aria-expanded={Boolean(position)}
        aria-controls={position ? popoverId : undefined}
        // body の末尾に出す吹き出しは読み上げの順で「?」の次に来ないので、開いている間は説明として結ぶ
        aria-describedby={position ? popoverId : undefined}
      >
        ?
      </button>
      {position &&
        createPortal(
          <span
            ref={popoverRef}
            id={popoverId}
            role="note"
            // 長い説明をキーボードでスクロールできるように（Tab の順には入れない）
            tabIndex={-1}
            className={`term-hint__popover${position.scrolls ? " term-hint__popover--scrolls" : ""}`}
            // 吹き出しの上にいる間は閉じない（長い説明をスクロールできるように）
            onPointerEnter={handleHoverEnter}
            onPointerLeave={handleHoverLeave}
            style={{
              top: position.top,
              bottom: position.bottom,
              left: position.left,
              width: position.width,
              maxHeight: position.maxHeight,
            }}
          >
            <TermHintPopoverBody
              meaning={meaning}
              explanation={explanation}
              period={period}
              periodLabel={t("termHintPeriodLabel")}
              readingLabel={t("termHintReadingLabel")}
              verifiedLabel={t("termHintVerifiedLabel")}
            />
          </span>,
          document.body,
        )}
    </span>
  );
}
