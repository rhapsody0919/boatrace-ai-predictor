import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAiCopyText } from "../../hooks/useAiCopyText";
import { getAiCopyPromptLabel } from "../../utils/aiCopyPrompts";
import { trackEvent } from "../../utils/analytics";
import { aiCopyEventOf } from "../../utils/shareEvents";

// 龍神の集計は押したときに取る。取る間は await が挟まるので、Safari が「押した操作の中」と見なせるよう
// ClipboardItem に Promise のまま渡す（使えない環境は取ってから writeText）
async function writeClipboard(textPromise) {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/plain": textPromise.then((text) => new Blob([text], { type: "text/plain" })),
      }),
    ]);
    return;
  }
  await navigator.clipboard.writeText(await textPromise);
}

export default function AiCopyButton({
  variant = "inline",
  raceId,
  prediction,
  race,
  venueCode,
  promptType,
  question = null,
  label = null,
  onCopy,
}) {
  const { t } = useTranslation();
  const { buildTextWithResearch, isReady } = useAiCopyText({
    raceId,
    prediction,
    race,
    venueCode,
  });

  const [copying, setCopying] = useState(false);

  if (!isReady) return null;

  const handleCopy = async () => {
    if (copying) return;
    setCopying(true);
    try {
      await writeClipboard(buildTextWithResearch(promptType, { question }));
      // コピーできたときだけ送る（BOA-822 の計測。展開予測の節を外す前後を比べる）
      // 質問の例（chip）は帯の中のボタンなので、計測の置き場は banner のまま（新しい値を足さない）
      const ev = aiCopyEventOf({ raceId, promptType, place: variant === "chip" ? "banner" : variant });
      if (ev) trackEvent(ev.name, ev.params);
      onCopy?.(t("aiCopy.toastSuccess"), "success");
    } catch {
      onCopy?.(t("aiCopy.toastError"), "error");
    } finally {
      setCopying(false);
    }
  };

  // 上のバナーと下のボタンは同じ機能なので、同じ見た目・同じ文言にそろえる（BOA-770 推奨12）
  const style = {
    border: "none",
    cursor: "pointer",
    borderRadius: "var(--radius-md)",
    fontWeight: 700,
    color: "#ffffff",
    background: "var(--gradient-primary)",
    whiteSpace: "nowrap",
    padding: "10px 18px",
    fontSize: "1rem",
    ...(variant === "inline" && { marginTop: "0.75rem" }),
  };

  const button = (
    <button
      type="button"
      className={`ai-copy-btn ai-copy-btn-${variant}`}
      onClick={handleCopy}
      disabled={copying}
      aria-busy={copying}
      // chip は帯の側の CSS（.ai-copy-btn-chip）で見た目を決める
      style={variant === "chip" ? undefined : { ...style, ...(copying && { opacity: 0.7, cursor: "progress" }) }}
    >
      {copying ? t("aiCopy.copying") : (label ?? t("aiCopy.bannerLabel"))}
    </button>
  );

  if (variant !== "inline") return button;

  // ページ末尾のボタンは単独だと SNS 共有の仲間に見え、どの質問が付くかも分からないため、
  // 上のバナーで選んでいる質問を添える（BOA-770 ファン評価）
  return (
    <div className="ai-copy-inline">
      {button}
      <p
        style={{
          margin: "6px 0 0",
          fontSize: "var(--font-size-sm)",
          color: "var(--text-secondary)",
        }}
      >
        {t("aiCopy.inlinePromptCaption", {
          label: getAiCopyPromptLabel(t, promptType),
        })}
      </p>
    </div>
  );
}
