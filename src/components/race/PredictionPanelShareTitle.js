/**
 * PredictionPanel の共有文（SNSシェアのタイトル）を組む
 */
import { generateInCautionShareText } from "../../utils/share";

/**
 * 共有文。発走前はイン崩れ注意度の文面（AI予想タブに本命・推奨・展開予測が出ないため。BOA-822 task 26）。
 * 確定後の共有文は展開予測の的中の文面だけだったので、展開予測を外した今は出さない（null でボタンを出さない。BOA-754）
 */
export function buildShareTitle(c) {
  if (c.isFinished) return null;
  return generateInCautionShareText(
    {
      venue: c.venueName || c.t("panel.unknownVenue"),
      raceNo: c.selectedRace?.raceNumber || "?",
      date: c.raceDate,
      isCancelled: c.isCancelled,
      inCaution: c.prediction?.inCaution ?? null,
    },
    c.t,
  );
}
