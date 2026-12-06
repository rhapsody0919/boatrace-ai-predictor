import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import AiCopyButton from "./AiCopyButton";
import AiCopyBatchButton from "./AiCopyBatchButton";
import AiCopyBannerPreviewBody from "./AiCopyBannerPreviewBody";
import { useAiCopyText } from "../../hooks/useAiCopyText";
import { useAiCopyScope } from "../../hooks/useAiCopyPrefs";
import { AI_COPY_SCOPE } from "../../hooks/useAiCopyResearchRows";
import { getAiCopyPromptLabel, getAiCopyPromptOptions } from "../../utils/aiCopyPrompts";
import { trackEvent } from "../../utils/analytics";
import { aiCopyEventOf } from "../../utils/shareEvents";
import "./AiCopyBanner.css";

// 2〜4個の選択肢を、押せる高さ（44px）のラジオとして並べる
function Choices({ label, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} className="ai-copy-banner__choices">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className="ai-copy-banner__choice"
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// 「変える」を開いた中。渡す範囲・質問の型・質問の例（押すとその質問付きでコピー）・展示前の注意・全文・断り
function AiCopyBannerSettings({
  id,
  raceId,
  race,
  venueCode,
  onCopy,
  promptType,
  onPromptTypeChange,
  exhibitionPublished,
  buildText,
  loadResearch,
  copyExample,
}) {
  const { t } = useTranslation();
  const [scope, setScope] = useAiCopyScope();
  const [previewOpen, setPreviewOpen] = useState(false);
  const scopes = [
    { value: AI_COPY_SCOPE.TABLE, label: t("aiCopy.scopeTable") },
    { value: AI_COPY_SCOPE.RYUJIN, label: t("aiCopy.scopeRyujin") },
  ];
  // 承認の画像の並び（1号艇 → 1マーク → 一番気になる）。キーの番号の順とは違う
  const exampleKeys = ["aiCopy.followUp1Material", "aiCopy.followUp3", "aiCopy.followUp2"];
  const questions = getAiCopyPromptOptions(t).map((o) => ({ value: o.type, label: o.label }));

  return (
    <div id={id} className="ai-copy-banner__settings">
      <p className="ai-copy-banner__label">{t("aiCopy.scopeHeading")}</p>
      <Choices label={t("aiCopy.scopeHeading")} options={scopes} value={scope} onChange={setScope} />
      <p className="ai-copy-banner__label">{t("aiCopy.questionHeading")}</p>
      <Choices
        label={t("aiCopy.questionHeading")}
        options={questions}
        value={promptType}
        onChange={onPromptTypeChange}
      />
      <p className="ai-copy-banner__label ai-copy-banner__label--divided">{t("aiCopy.chipHeading")}</p>
      <div className="ai-copy-banner__chips">
        {exampleKeys.map((key) => (
          <button key={key} type="button" className="ai-copy-btn-chip" onClick={() => copyExample(t(key))}>
            {t(key)}
          </button>
        ))}
      </div>
      {exhibitionPublished === false && <p className="ai-copy-banner__note">{t("aiCopy.exhibitionBeforeNote")}</p>}
      <AiCopyBatchButton raceId={raceId} venueCode={venueCode} race={race} onCopy={onCopy} />
      <button
        type="button"
        className="ai-copy-banner__toggle ai-copy-banner__preview-toggle"
        aria-expanded={previewOpen}
        onClick={() => setPreviewOpen((prev) => !prev)}
      >
        {t("aiCopy.previewToggleLabel")}
        <span aria-hidden="true" className="ai-copy-banner__caret" data-open={previewOpen}>
          ▾
        </span>
      </button>
      {previewOpen && (
        <AiCopyBannerPreviewBody buildText={buildText} loadResearch={loadResearch} promptType={promptType} />
      )}
      <p className="ai-copy-banner__note">{t("aiCopy.promptDisclaimer")}</p>
      <p className="ai-copy-banner__note">{t("home.aiIntro.ageNotice")}</p>
    </div>
  );
}

// 閉じた形が標準（主ボタン・展示の札・使い方の1行・今の設定の1行）。範囲・質問・質問の例・全文は「変える」を開いた中
export default function AiCopyBanner({
  raceId,
  prediction,
  race,
  venueCode,
  promptType,
  onPromptTypeChange,
  onCopy,
}) {
  const { t } = useTranslation();
  // 開閉は覚えず、毎回閉じた形から（オーナー 2026-12-06「長くてうざい」）
  const [open, setOpen] = useState(false);
  const [scope] = useAiCopyScope();
  const settingsId = useId();
  // AiCopyButton自体もisReadyで自身を隠すが、帯の他の要素だけが先に出て肝心のボタンが無い
  // 壊れて見える状態を避けるため、帯全体をisReadyでゲートする（同じキャッシュ済みフックの再呼び出しのため
  // 追加のデータ取得コストは発生しない）
  const { isReady, exhibitionPublished, buildText, loadResearch, buildTextWithResearch } = useAiCopyText({
    raceId,
    prediction,
    race,
    venueCode,
  });

  if (!isReady) return null;

  // 質問の例は、押したときにだけ文を組む（例ごとに useAiCopyText を mount すると、展示の取得が開くたびに走る）。
  // 取る間に await が挟まるので、Safari のために ClipboardItem に Promise のまま渡す（AiCopyButton と同じ）
  const copyExample = async (question) => {
    const text = buildTextWithResearch(promptType, { question });
    try {
      await (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write
        ? navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((x) => new Blob([x], { type: "text/plain" })) })])
        : text.then((x) => navigator.clipboard.writeText(x)));
      const ev = aiCopyEventOf({ raceId, promptType, place: "banner" });
      if (ev) trackEvent(ev.name, ev.params);
      onCopy?.(t("aiCopy.toastSuccess"), "success");
    } catch {
      onCopy?.(t("aiCopy.toastError"), "error");
    }
  };
  const scopeLabel = t(scope === AI_COPY_SCOPE.TABLE ? "aiCopy.scopeTable" : "aiCopy.scopeRyujin");
  return (
    <div className="ai-copy-banner">
      <div className="ai-copy-banner__head">
        <AiCopyButton
          variant="banner"
          raceId={raceId}
          prediction={prediction}
          race={race}
          venueCode={venueCode}
          promptType={promptType}
          onCopy={onCopy}
        />
        {exhibitionPublished !== null && (
          <span className="ai-copy-banner__badge">
            {t(exhibitionPublished ? "aiCopy.badgeAfter" : "aiCopy.badgeBefore")}
          </span>
        )}
      </div>
      <p className="ai-copy-banner__usage">{t("aiCopy.bannerUsage")}</p>
      <div className="ai-copy-banner__summary">
        <span>
          {t("aiCopy.bannerSummary", { scope: scopeLabel, question: getAiCopyPromptLabel(t, promptType) })}
        </span>
        <button
          type="button"
          className="ai-copy-banner__toggle"
          aria-expanded={open}
          aria-controls={settingsId}
          onClick={() => setOpen(!open)}
        >
          {t("aiCopy.bannerChange")}
          <span aria-hidden="true" className="ai-copy-banner__caret" data-open={open}>
            ▾
          </span>
        </button>
      </div>
      {open && (
        <AiCopyBannerSettings
          id={settingsId}
          raceId={raceId}
          race={race}
          venueCode={venueCode}
          onCopy={onCopy}
          promptType={promptType}
          onPromptTypeChange={onPromptTypeChange}
          exhibitionPublished={exhibitionPublished}
          buildText={buildText}
          loadResearch={loadResearch}
          copyExample={copyExample}
        />
      )}
    </div>
  );
}
