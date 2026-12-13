import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import { BetSimTopBody } from "../race/assist/BetSimTop";
import { useThinkingAssistData } from "../../hooks/useThinkingAssistData";
import { assistV16Of } from "../../pure/predictionAssistState";
import { similarSummary } from "../../pure/predictionAssistScope.js";
import { popularityRanks } from "../../utils/oddsMath";
import { formatObservedTime } from "../../utils/weatherInfo";
import { ASSIST_COPY as C } from "../../data/thinkingAssistCopy";
// 中身（BetSimTopBody）の ta- のクラスは思考アシストの CSS が持つ。部品の CSS を足さず同じ見た目にする
import "../race/assist/ThinkingAssist.css";

/**
 * /my のレースボード「類似レースで多かった3連単」（race-board.md §3 `myRace.bet.similarTop`）。
 * 取りと値は思考アシストの買い目レンズと同じ（useThinkingAssistData。時点は展示から決める既定、キャッシュ共有）。
 * 中身は BetSimTopBody（題は部品の枠が持つので、中の見出しは出さない）。予想の材料なので「結果を保証しない」を添える（20歳の行はページの末尾にあるので重ねない。ファン評価 P3）
 */
function simTopOf(data) {
  const race = data.racecard.data;
  const { v16Off, absentKnown } = assistV16Of(data);
  const trifecta = data.odds.data?.trifecta ?? {};
  return {
    v16Off,
    absentKnown,
    m: {
      similar: v16Off ? null : similarSummary(data.similar.data?.similar),
      bet: {
        trifecta,
        ranks: popularityRanks(trifecta),
        oddsAt: formatObservedTime(data.odds.data?.capturedAt),
        finished: Boolean(race?.result?.finished),
        trifectaFinal: data.odds.data?.byType?.trifecta?.final === true,
      },
    },
  };
}

const busy = (s) => s.status === "loading" || s.status === "idle";

export default function MyRaceBetSimTop({ raceId }) {
  const { t } = useTranslation();
  const data = useThinkingAssistData(raceId);
  // 出走表の失敗。取り直しはページごと（useDatePredictions に取り直しは無い。今節の得点率の部品と同じ）
  if (data.racecard.status === "error") return <InlineFetchError onRetry={() => window.location.reload()} />;
  if (data.similar.status === "error") return <InlineFetchError onRetry={data.similar.retry} />;
  if (data.racecard.status === "loading" || busy(data.facts) || busy(data.similar)) {
    return <div className="my-part-loading" aria-hidden="true" />;
  }
  const { v16Off, absentKnown, m } = simTopOf(data);
  const empty = v16Off ? (absentKnown ? C.stateAbsent : C.stateNotSaved) : !m.similar || m.similar.topTrifecta.length === 0 ? t("myBoard.raceBody.bet.noSimilar") : null;
  return (
    <div className="my-bet-sim" style={{ display: "grid", gap: "var(--spacing-2)" }} data-testid="my-race-bet-similar">
      {empty ? <p className="ta-note my-bet-sim__empty">{empty}</p> : <BetSimTopBody m={m} />}
      {data.odds.status === "error" && !empty && <p className="ta-note">{C.partFailed(C.partOdds)}</p>}
      <p className="ta-note my-bet-sim__disc">{t("myBoard.raceBody.bet.disclaimer")}</p>
    </div>
  );
}
