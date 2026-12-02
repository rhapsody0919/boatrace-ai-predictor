import { useTranslation } from "react-i18next";
import AiCopyButton from "./AiCopyButton";
import AiCopyBannerSettings from "./AiCopyBannerSettings";
import { useAiCopyText } from "../../hooks/useAiCopyText";
import { useAiCopyBandOpen, useAiCopyScope } from "../../hooks/useAiCopyPrefs";
import { AI_COPY_SCOPE } from "../../hooks/useAiCopyResearchRows";
import { getAiCopyPromptLabel } from "../../utils/aiCopyPrompts";
import "./AiCopyBanner.css";

const SETTINGS_ID = "ai-copy-banner-settings";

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
  const [open, setOpen] = useAiCopyBandOpen();
  const [scope] = useAiCopyScope();
  // AiCopyButton自体もisReadyで自身を隠すが、帯の他の要素だけが先に出て肝心のボタンが無い
  // 壊れて見える状態を避けるため、帯全体をisReadyでゲートする（同じキャッシュ済みフックの再呼び出しのため
  // 追加のデータ取得コストは発生しない）
  const { isReady, exhibitionPublished, buildText, loadResearch } = useAiCopyText({
    raceId,
    prediction,
    race,
    venueCode,
  });

  if (!isReady) return null;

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
          aria-controls={SETTINGS_ID}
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
          id={SETTINGS_ID}
          raceId={raceId}
          prediction={prediction}
          race={race}
          venueCode={venueCode}
          promptType={promptType}
          onPromptTypeChange={onPromptTypeChange}
          exhibitionPublished={exhibitionPublished}
          buildText={buildText}
          loadResearch={loadResearch}
          onCopy={onCopy}
        />
      )}
    </div>
  );
}
