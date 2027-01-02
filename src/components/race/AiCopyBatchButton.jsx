import { useState } from "react";
import { useTranslation } from "react-i18next";
import { buildBatchText, selectBatchRaces, useBatchRaces } from "../../hooks/useAiCopyBatch";
import { parseRaceId } from "../../utils/raceId";
import { trackEvent } from "../../utils/analytics";
import { aiCopyEventOf } from "../../utils/shareEvents";

// 「変える」を開いた中の、同じ会場の締切前のレースをまとめてコピーするボタン。
// 締切前のレースが1つ以下なら出さない。押しても新しい取得はしない（useAiCopyBatch の冒頭）
export default function AiCopyBatchButton({ raceId, venueCode, race, onCopy }) {
  const { t, i18n } = useTranslation();
  const { dayRaces, failed } = useBatchRaces(raceId, venueCode);
  const [copying, setCopying] = useState(false);
  if (failed)
    return (
      <div className="ai-copy-banner__batch">
        <p className="ai-copy-banner__note">{t("aiCopy.batchUnavailable")}</p>
      </div>
    );
  // 締切の時刻は、開いたときでなく押したときの今で選び直す
  const date = parseRaceId(raceId)?.date ?? "";
  const pick = (now) => selectBatchRaces(dayRaces, venueCode, { date, now });
  const races = pick(new Date());
  if (!dayRaces || races.length < 2) return null;

  const venueName = venueCode ? t(`venues.${venueCode}`, race?.venue ?? "") : (race?.venue ?? "");
  const handleCopy = async () => {
    if (copying) return;
    setCopying(true);
    try {
      const now = new Date();
      const latest = pick(now);
      if (latest.length === 0) throw new Error("締切前のレースが無くなった");
      const text = buildBatchText({
        t,
        venueName,
        races: latest,
        raceId,
        lang: i18n.resolvedLanguage,
        now,
      });
      await navigator.clipboard.writeText(text);
      const ev = aiCopyEventOf({ raceId, promptType: "batch", place: "batch" });
      if (ev) trackEvent(ev.name, ev.params);
      onCopy?.(t("aiCopy.toastSuccess"), "success", ev);
    } catch {
      onCopy?.(t("aiCopy.toastError"), "error");
    } finally {
      setCopying(false);
    }
  };

  return (
    <div className="ai-copy-banner__batch">
      <button
        type="button"
        className="ai-copy-banner__batch-btn"
        onClick={handleCopy}
        disabled={copying}
        aria-busy={copying}
      >
        {copying
          ? t("aiCopy.copying")
          : (
            <>
              {t("aiCopy.batchButton", { venue: venueName })}
              <span className="ai-copy-banner__nowrap">
                {t("aiCopy.batchRange", {
                  first: races[0].raceNumber,
                  last: races[races.length - 1].raceNumber,
                  count: races.length,
                })}
              </span>
            </>
          )}
      </button>
      <p className="ai-copy-banner__note">{t("aiCopy.batchScope")}</p>
      <p className="ai-copy-banner__note">{t("aiCopy.batchQuestionNote")}</p>
    </div>
  );
}
