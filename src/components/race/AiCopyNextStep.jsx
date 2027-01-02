/**
 * AI用にコピーした後の「次にすること」の箱。閉じるまで残す（ご意見に出走表が貼られて届いた。コピーの後の行き先を出す）。
 * 開くのは AI のトップだけで、コピーした文は URL に載せない。
 * 閉じるのは ×・Escape・別のレースやタブへ移ったとき・右上のメニューを開いたとき（下の項目が箱の裏に入る）。
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { getAiCopyPromptLabel } from "../../utils/aiCopyPrompts";
import { trackEvent } from "../../utils/analytics";
import { RACE_TAB_PARAM } from "../../utils/raceUrlState";
import "./AiCopyNextStep.css";

const AI_DESTINATIONS = [
  { dest: "chatgpt", name: "ChatGPT", url: "https://chatgpt.com/" },
  { dest: "gemini", name: "Gemini", url: "https://gemini.google.com/app" },
];

const EXTRA_LABEL_KEYS = { result: "aiCopy.nextLabelResult", batch: "aiCopy.nextLabelBatch" };

// copy は ai_copy の計測と同じ { params }（label があれば見出しはそれ）。無ければ何をコピーしたかは書かない
function copiedLabel(t, copy) {
  if (copy?.label) return copy.label;
  const type = copy?.params?.ai_copy_prompt;
  if (!type) return null;
  return EXTRA_LABEL_KEYS[type] ? t(EXTRA_LABEL_KEYS[type]) : getAiCopyPromptLabel(t, type);
}

// 下端の固定表示の上に置く高さ。レース詳細の下部ナビ（会場の切り替え・前後のレース。PC では高さ 0）と、
// Cookie の確認（最前面の全幅。ナビを覆うので、足さずに高い方を取る）
const coveredBottom = () =>
  Math.max(0, ...[".race-bottom-nav", ".cookie-consent"].map((s) => document.querySelector(s)?.offsetHeight ?? 0));

export default function AiCopyNextStep({ raceId, copy, openerRef, onAssist, onClose }) {
  const { t } = useTranslation();
  const { pathname, search } = useLocation();
  const here = `${pathname}|${new URLSearchParams(search).get(RACE_TAB_PARAM)}`;
  const [openedAt] = useState(here);
  const [lift, setLift] = useState(coveredBottom);
  const boxRef = useRef(null);

  useEffect(() => {
    if (here !== openedAt) onClose();
  }, [here, openedAt, onClose]);

  useEffect(() => {
    const onClick = (e) => e.target.closest?.(".menu-btn") && onClose();
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [onClose]);

  // Cookie の確認は body の直下に出る。後から閉じたら、測り直して浮いたままにしない
  useEffect(() => {
    const observer = new MutationObserver(() => setLift(coveredBottom()));
    observer.observe(document.body, { childList: true });
    return () => observer.disconnect();
  }, []);

  // 続けて別の文をコピーしたときも、箱へフォーカスを移す（キーボードで開くボタンへ進める）
  useEffect(() => {
    boxRef.current?.focus({ preventScroll: true });
  }, [copy]);

  // 利用者が閉じたら、押したコピーのボタンへ戻す
  const close = () => {
    onClose();
    if (openerRef.current?.isConnected) openerRef.current.focus({ preventScroll: true });
  };
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const label = copiedLabel(t, copy);
  const trackOpen = (dest) => trackEvent("ai_copy_open", { race_id: raceId, ...copy?.params, ai_copy_dest: dest });

  return createPortal(
    <div
      ref={boxRef}
      className="ai-copy-next"
      role="status"
      aria-live="polite"
      tabIndex={-1}
      style={lift ? { "--ai-copy-next-lift": `${lift}px` } : undefined}
    >
      <p className="ai-copy-next__title">
        {label ? t("aiCopy.nextCopiedOf", { label }) : t("aiCopy.nextCopied")}
      </p>
      <button type="button" className="ai-copy-next__close" aria-label={t("aiCopy.toastClose")} onClick={close}>
        ×
      </button>
      <p className="ai-copy-next__hint">{t("aiCopy.nextHint")}</p>
      <div className="ai-copy-next__links">
        {AI_DESTINATIONS.map(({ dest, name, url }) => (
          <a
            key={dest}
            className="ai-copy-next__link"
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackOpen(dest)}
          >
            {t("aiCopy.nextOpen", { name })}
          </a>
        ))}
      </div>
      <p className="ai-copy-next__other">{t("aiCopy.nextOther")}</p>
      {onAssist && (
        <button type="button" className="app-toast-action ai-copy-next__assist" onClick={onAssist}>
          {t("aiCopy.toastAssist")}
        </button>
      )}
    </div>,
    document.body,
  );
}
