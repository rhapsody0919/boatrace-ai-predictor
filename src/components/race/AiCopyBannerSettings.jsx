import { useState } from "react";
import { useTranslation } from "react-i18next";
import AiCopyButton from "./AiCopyButton";
import AiCopyBannerPreviewBody from "./AiCopyBannerPreviewBody";
import { useAiCopyScope } from "../../hooks/useAiCopyPrefs";
import { AI_COPY_SCOPE } from "../../hooks/useAiCopyResearchRows";
import { aiCopyFollowUpKeys, getAiCopyPromptOptions } from "../../utils/aiCopyPrompts";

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
export default function AiCopyBannerSettings({
  id,
  raceId,
  prediction,
  race,
  venueCode,
  promptType,
  onPromptTypeChange,
  exhibitionPublished,
  buildText,
  loadResearch,
  onCopy,
}) {
  const { t } = useTranslation();
  const [scope, setScope] = useAiCopyScope();
  const [previewOpen, setPreviewOpen] = useState(false);
  const scopes = [
    { value: AI_COPY_SCOPE.TABLE, label: t("aiCopy.scopeTable") },
    { value: AI_COPY_SCOPE.RYUJIN, label: t("aiCopy.scopeRyujin") },
  ];
  // 承認の画像の並び（1号艇 → 1マーク → 一番気になる）。キーの番号の順とは違う
  const [k1, k2, k3] = aiCopyFollowUpKeys();
  const exampleKeys = [k1, k3, k2];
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
          <AiCopyButton
            key={key}
            variant="chip"
            raceId={raceId}
            prediction={prediction}
            race={race}
            venueCode={venueCode}
            promptType={promptType}
            question={t(key)}
            label={t(key)}
            onCopy={onCopy}
          />
        ))}
      </div>
      {exhibitionPublished === false && <p className="ai-copy-banner__note">{t("aiCopy.exhibitionBeforeNote")}</p>}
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
