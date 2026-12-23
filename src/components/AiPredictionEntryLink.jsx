import { Fragment } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AI_PREDICTION_ENTRY } from "../pure/aiPredictionPage.js";
import { trackEvent } from "../utils/analytics.js";

/**
 * /ai-prediction（AI予想の仕組みと成績。ja 専用）への入口のリンク。アンカーはどの置き場でも AI_PREDICTION_ENTRY の字
 * （spec §7）。押すと GA4 の ai_page_entry_click を linkSource つきで送る（spec §8。link_source: top / top_picks / today / footer / race_tab / accuracy。top_picks は OuterAlertSection が直に送る）
 *
 * /ai-prediction は ja 専用のため、ja 以外では何も出さない（呼び手が言語を見なくてよい）。block のときは <p> で包む
 *
 * @param {{block?: boolean, linkSource: "top"|"today"|"footer"|"race_tab"|"accuracy", withNote?: boolean}} props
 */
export default function AiPredictionEntryLink({ linkSource, withNote = false, block = false }) {
  const { i18n } = useTranslation();
  if (i18n.resolvedLanguage !== "ja") return null;
  const Wrap = block ? "p" : Fragment;
  const wrapProps = block ? { className: "ai-prediction-entry" } : {};
  return (
    <Wrap {...wrapProps}>
      <Link
        to={AI_PREDICTION_ENTRY.href}
        onClick={() => trackEvent("ai_page_entry_click", { link_source: linkSource })}
      >
        {AI_PREDICTION_ENTRY.text}
      </Link>
      {withNote && <> <span>{AI_PREDICTION_ENTRY.note}</span></>}
    </Wrap>
  );
}
