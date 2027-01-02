/**
 * RaceCard の表示用の値を作る純関数（RaceCard.jsx から移した。出力は変えない）
 */

import { getRaceStatus, RACE_STATUS } from "../../utils/raceStatus";
import { isRaceCancelled } from "../../utils/raceCancellation";
import { RACE_OUTCOME, getRaceOutcomeState } from "../../utils/raceOutcome";
import { getDeadlineStatus } from "../../utils/raceDeadlineStatus";

// 注意度の札から押したときの AI予想タブ。ボット向け HTML のモデルと同じ関数（src/pure/raceTabHref.js）
export { aiTabHref } from "../../pure/raceTabHref.js";

const cautionLineColor = (inCaution) => {
  if (inCaution?.level === "high") return "var(--color-warning-dark-text)";
  if (inCaution?.level === "low") return "var(--color-success-text)";
  return null;
};

// 不成立は「不成立」、一部返還は枠線の「返還あり」（展開予測の的中・外れの札は BOA-822 の公開でやめた）
const outcomeFlags = (result) => {
  const outcome = result?.finished ? getRaceOutcomeState(result) : null;
  return {
    isNoRace: outcome === RACE_OUTCOME.NO_RACE,
    isPartialRefund: outcome === RACE_OUTCOME.PARTIAL_REFUND,
  };
};

/** now が null は「今が分からない」（サーバーの描画と hydrate の1回目）。受付の状態を決めない */
export function deriveRaceCardState(race, nowHHMM, now = new Date()) {
  const racePrediction = race.rawData;
  const result = racePrediction?.result;
  const status = getRaceStatus({ startTime: race.startTime, result }, nowHHMM);
  // 中止・順延の確定検知（BOA-254）。暫定検知（"tentative"）はまだ誤検出の
  // 可能性があるため、既存の受付中/結果反映待ち表示のまま変更しない
  const isCancelled = isRaceCancelled(racePrediction);
  // 締切ステータスのライブ表示（BOA-243）。中止確定レースは既存の中止表示を
  // 優先し、この新バッジ・カウントダウンは出さない（FR3）
  const deadlineStatus =
    isCancelled || !now
      ? null
      : getDeadlineStatus(race.id, race.startTime, now);
  // BOA-822: 旧指数の札と展開予測の的中/外れをやめ、イン崩れ注意度の段の札と割合にする。
  // 左の色線は崩れやすい・堅めだけ（真ん中の段は札の枠線だけ。承認モック mock/2-lists-375.png）
  // 中止確定のレースは段の札・色線を出さない（ホームの上位と同じく外す。PR #1602 レビュー）
  const inCaution = isCancelled ? null : (racePrediction?.inCaution ?? null);
  return {
    result,
    isAwaitingResult: status === RACE_STATUS.AWAITING_RESULT,
    isCancelled,
    deadlineStatus,
    // 締切前(UPCOMING)以外は見た目でも一目で分かるよう、トップバー・見出し・
    // ボタンをグレーアウトする（バッジの発色は維持し、的中/外れ・結果反映待ちの
    // 視認性を落とさない）
    isPastDeadline: status !== RACE_STATUS.UPCOMING,
    inCaution,
    inCautionLine: cautionLineColor(inCaution),
    ...outcomeFlags(result),
  };
}
