/**
 * 勝率の推移（公式の期別成績の段）の中身。値は useRacerPeriodStats が取る racer_period_stats の直近5期
 * （範囲・グレードの絞り込みは効かない。公式の期の値なので）。取得の失敗は InlineFetchError で出し取り直せる。
 */
import { useTranslation } from "react-i18next";
import InlineFetchError from "../../InlineFetchError";
import TermHintButton from "../TermHintButton.jsx";
import WinRateStepChart from "./WinRateStepChart";
import TrendLoading from "./TrendLoading";
import { winRateSteps } from "../../../pure/racerWinRateSteps.js";

const slash = (d) => `${d.slice(2, 4)}/${d.slice(5, 7)}`;
// 右端の期の勝率（一覧の見出しが「右端の期」なので、その期に記録の無い艇は前の期の値でなく「—」。ファン評価 11/25）
const lastWinRate = (steps) => steps?.at(-1)?.winRate.toFixed(2) ?? null;

export default function WinRateTrend({
  periodStats,
  periodFailed,
  retryPeriod,
  raceDate,
  sortedPlayers,
  selectedBoat,
  renderPicker,
  chartHeight,
}) {
  const { t } = useTranslation();
  if (periodFailed)
    return (
      <div className="trc-wrap">
        <InlineFetchError onRetry={retryPeriod} />
      </div>
    );
  if (periodStats === undefined)
    return (
      <div className="trc-wrap trc-wrap--wide">
        <TrendLoading
          height={chartHeight}
          pickRow
          picker={renderPicker(
            () => false,
            null,
            () => null,
          )}
          note={t("basicInfo.trend.winRateNote")}
        />
      </div>
    );
  const steps = winRateSteps(
    periodStats,
    sortedPlayers.map((p) => p.racerId),
    raceDate,
  );
  const stepsByBoat = new Map(
    sortedPlayers
      .map((p) => [p.number, steps?.byRacer.get(p.racerId)])
      .filter(([, s]) => s?.some(Boolean)),
  );
  if (!steps || stepsByBoat.size === 0)
    return (
      <div className="trc-wrap">
        <p className="trc-note">{t("basicInfo.trend.noRecord")}</p>
      </div>
    );
  const selected = stepsByBoat.has(selectedBoat)
    ? selectedBoat
    : [...stepsByBoat.keys()][0];
  return (
    <div className="trc-wrap trc-wrap--wide">
      {/* 1200px 以上は左に段・右に6艇の一覧と注記（走ごとの線と同じ、オーナー 11/25 の案 A） */}
      <div className="race-split trc-split">
        <div className="race-split__main">
          <WinRateStepChart
            stepsByBoat={stepsByBoat}
            periods={steps.periods}
            selected={selected}
            height={chartHeight}
          />
        </div>
        <div className="race-split__side">
          {/* 艇の選びは走ごとの線と同じ部品（BasicInfoTrend の BoatPicker。相互の import を避けて渡してもらう） */}
          {renderPicker(
            (boat) => stepsByBoat.has(boat),
            selected,
            (boat) => lastWinRate(stepsByBoat.get(boat)),
          )}
          <p className="trc-note">
            {t("basicInfo.trend.winRateNote")}
            <TermHintButton
              termKey="basicTermWinRate"
              period={t("basicInfo.trend.winRatePeriod")}
            />
            {steps.pending &&
              t("basicInfo.trend.winRateNotYet", {
                from: slash(steps.pending.calcFrom),
                to: slash(steps.pending.calcTo),
              })}
          </p>
        </div>
      </div>
    </div>
  );
}
