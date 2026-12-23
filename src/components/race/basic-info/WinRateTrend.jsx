/**
 * 勝率の推移（公式の期別成績の段）の中身。値は useRacerPeriodStats が取る racer_period_stats の直近5期
 * （範囲・グレードの絞り込みは効かない。公式の期の値なので）。取得の失敗は InlineFetchError で出し取り直せる。
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../../InlineFetchError";
import TermHintButton from "../TermHintButton.jsx";
import WinRateStepChart from "./WinRateStepChart";
import TrendLoading from "./TrendLoading";
import { winRateSteps } from "../../../pure/racerWinRateSteps.js";
import { getRacersTermStats } from "../../../services/racerQueries7.js";
import { midSteps, midTermsForRace } from "../../../pure/winRateMidTerm.js";
import { getTodayJST } from "../../../utils/dateUtils";

const slash = (d) => `${d.slice(2, 4)}/${d.slice(5, 7)}`;
// 右端の期の勝率（一覧の見出しが「右端の期」なので、その期に記録の無い艇は前の期の値でなく「—」。ファン評価 11/25）
const lastWinRate = (steps) => steps?.at(-1)?.winRate.toFixed(2) ?? null;

// 公式の最後の段より後ろの半年（当サイトの集計）の6艇分。勝率のタブが開いている間だけ取る（出走前のレースだけ。midTermsForRace）。
// 戻りは {key, terms, rows} か {key, failed}。key が合わない間は未取得として扱う
function useMidRows(lastCalcTo, raceDate, today, idsKey) {
  const [load, setLoad] = useState(null);
  const key = `${lastCalcTo}|${raceDate}|${today}|${idsKey}`;
  useEffect(() => {
    const terms = midTermsForRace(lastCalcTo, raceDate, today);
    const racerIds = idsKey ? idsKey.split(",").map(Number) : [];
    if (terms.length === 0 || racerIds.length === 0) return undefined;
    let cancelled = false;
    Promise.all(terms.map((t) => getRacersTermStats(racerIds, t.start).then((m) => [t.start, m])))
      .then((all) => !cancelled && setLoad({ key, terms, rows: new Map(all) }))
      .catch((err) => {
        console.error("当サイト集計の半年の取得エラー:", err?.message);
        if (!cancelled) setLoad({ key, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [key, lastCalcTo, raceDate, today, idsKey]);
  return load?.key === key ? load : null;
}

// 公式の段（periods・各艇の steps）の右に、足す半年の段を並べる。足さないとき（ms が null）はそのまま
function withMid(periods, stepsByBoat, sortedPlayers, ms) {
  if (!ms) return { periods, stepsByBoat };
  return {
    periods: [...periods, ...ms.periods],
    stepsByBoat: new Map(
      sortedPlayers
        .filter((p) => stepsByBoat.has(p.number))
        .map((p) => [p.number, [...stepsByBoat.get(p.number), ...(ms.byRacer.get(p.racerId) ?? ms.periods.map(() => null))]]),
    ),
  };
}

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
  const today = getTodayJST();
  const steps = winRateSteps(
    periodStats,
    sortedPlayers.map((p) => p.racerId),
    raceDate,
  );
  const idsKey = sortedPlayers.map((p) => p.racerId).filter(Boolean).join(",");
  const mid = useMidRows(steps?.periods.at(-1)?.calcTo, raceDate, today, idsKey);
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
  // 当サイト集計の半年を、公式の段の右に足す（点線。右端の札・押したときの枠にも出る）。失敗は図の下の1行で知らせる
  const ms = mid?.rows ? midSteps(mid.terms, mid.rows, idsKey.split(",").map(Number), today) : null;
  const { periods: chartPeriods, stepsByBoat: chartSteps } = withMid(steps.periods, stepsByBoat, sortedPlayers, ms);
  return (
    <div className="trc-wrap trc-wrap--wide">
      {/* 1200px 以上は左に段・右に6艇の一覧と注記（走ごとの線と同じ、オーナー 11/25 の案 A） */}
      <div className="race-split trc-split">
        <div className="race-split__main">
          <WinRateStepChart
            stepsByBoat={chartSteps}
            periods={chartPeriods}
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
            {ms && t("basicInfo.trend.midNote")}
            {mid?.failed && t("basicInfo.trend.midFailed")}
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
