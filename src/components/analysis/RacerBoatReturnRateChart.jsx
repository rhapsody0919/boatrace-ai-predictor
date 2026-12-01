/**
 * RacerBoatReturnRateChart - 選手×艇番別 回収率分析（BOA-167）
 * 本日開催中の会場・レースを選ぶと、出走6選手それぞれについて
 * 過去180日間・同じ艇番で出走したレースでの単勝回収率・複勝回収率を表示する。
 * AI予想モデルの確率は使わず、過去の実績払戻金のみを集計する。
 */
import { useTranslation } from "react-i18next";
import { useVenueRaceSelector } from "../../hooks/useVenueRaceSelector";
import TermHintButton from "../race/TermHintButton";
import RacerBoatReturnRateChartControls from "./RacerBoatReturnRateChartControls";
import RacerBoatReturnRateChartTable from "./RacerBoatReturnRateChartTable";
import { useRacerBoatReturnRateBreakdown } from "./RacerBoatReturnRateChartData";
import "./MotorConditionChart.css";

// 集計の始まりの日（getRaceRacerBoatReturnRate と同じく今日から180日前）。「?」の頭の集計期間に出す
function periodFrom() {
  const d = new Date();
  d.setDate(d.getDate() - 180);
  return d.toISOString().split("T")[0].replaceAll("-", "/");
}

function RacerBoatReturnRateChart({
  initialVenueCode = null,
  initialRaceId = null,
  embedded = false,
}) {
  const { t } = useTranslation();
  const {
    venues,
    selectedVenue,
    setSelectedVenue,
    races,
    selectedRace,
    setSelectedRace,
    loading,
    setLoading,
    error,
    setError,
  } = useVenueRaceSelector({ initialVenueCode, initialRaceId, embedded, t });
  const breakdown = useRacerBoatReturnRateBreakdown({
    selectedRace,
    setLoading,
    setError,
    t,
  });

  return (
    <div className="motor-condition-container">
      {!embedded && (
        <>
          {/* 説明文と注記は画面に残さず「?」へ。期間は見出しの横の札と「?」の頭（案B、G4 T-23） */}
          <h2>
            {t("analysis.returnRate.title")}
            <TermHintButton
              termKey="returnRateTool"
              period={t("analysis.returnRate.period", { from: periodFrom() })}
            />
            <span className="rb-period">{t("analysis.returnRate.periodChip")}</span>
          </h2>
        </>
      )}

      {!embedded && (
        <RacerBoatReturnRateChartControls
          venues={venues}
          loading={loading}
          selectedVenue={selectedVenue}
          setSelectedVenue={setSelectedVenue}
          races={races}
          selectedRace={selectedRace}
          setSelectedRace={setSelectedRace}
          t={t}
        />
      )}

      {loading && <div className="loading-state">{t("analysis.loading")}</div>}
      {error && (
        <div className="error-state">
          {t("analysis.error", { message: error })}
        </div>
      )}

      {!loading && !error && breakdown.length > 0 && (
        <RacerBoatReturnRateChartTable
          breakdown={breakdown}
          t={t}
        />
      )}

    </div>
  );
}

export default RacerBoatReturnRateChart;
