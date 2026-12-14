import { Link } from "react-router-dom";
import { AI_PREDICTION_ENTRY } from "../pure/aiPredictionPage.js";
import { trackEvent } from "../utils/analytics.js";

/**
 * /ai-prediction（AI予想の仕組みと成績。ja 専用）への入口のリンク。アンカーはどの置き場でも AI_PREDICTION_ENTRY の字
 * （spec §7）。押すと GA4 の ai_page_entry_click を linkSource つきで送る（spec §8。link_source: top / today / race_tab / accuracy）
 *
 * @param {{linkSource: "top"|"today"|"race_tab"|"accuracy", withNote?: boolean}} props
 */
export default function AiPredictionEntryLink({ linkSource, withNote = false }) {
  return (
    <>
      <Link
        to={AI_PREDICTION_ENTRY.href}
        onClick={() => trackEvent("ai_page_entry_click", { link_source: linkSource })}
      >
        {AI_PREDICTION_ENTRY.text}
      </Link>
      {withNote && <> <span>{AI_PREDICTION_ENTRY.note}</span></>}
    </>
  );
}
