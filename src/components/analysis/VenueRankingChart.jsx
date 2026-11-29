/**
 * VenueRankingChart - 会場ランキング（BOA-171、BOA-267で90日指標を追加）
 * 「本日限定」（固い場・荒れている場・イン逃げ率・万舟率、本日の結果確定済み
 * レースのみが対象）と「直近90日実績」（1号艇勝率、全24会場）の2グループを
 * 表示する。タブ名・見出しから「本日の」を外しているのは、90日指標を追加した
 * ことで「このタブ全体が本日限定」という前提が成り立たなくなったため
 * （2026-09-15、ユーザー指摘を受けて修正。両グループを見出しで明確に分離する）
 * 90日の1号艇の1着率は、24会場を並べ、全会場の平均（レース数で重みづけ）を真ん中の点線にして、平均との差を灰の棒で左右に伸ばす（G4 T-05、plan.md §14）
 */
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  getTodaysVenueRanking,
  getVenueFirstWinRateRanking,
} from "../../services/venueQueries2.js";
import RateBars from "./RateBars";
import "./MotorConditionChart.css";

function RankingTable({ title, rows, emptyMessage, valueHeader, formatValue }) {
  const { t } = useTranslation();
  return (
    <div className="table-wrapper">
      <h3 className="selected-motor-heading">{title}</h3>
      {rows.length === 0 ? (
        <div className="empty-state">{emptyMessage}</div>
      ) : (
        <table className="motor-ranking-table">
          <thead>
            <tr>
              <th>{t("analysis.rankHeader")}</th>
              <th>{t("analysis.venueHeader")}</th>
              <th>{valueHeader}</th>
              <th>{t("analysis.venueRanking.raceCountHeader")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr
                key={row.venue_code}
                className="motor-ranking-row non-clickable-row"
              >
                <td className="rank">{idx + 1}</td>
                <td>{t(`venues.${row.venue_code}`, String(row.venue_code))}</td>
                <td className="rate">{formatValue(row)}</td>
                <td className="rate">{row.race_count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function TodayGroup({ ranking }) {
  const { t } = useTranslation();
  return (
    <>
      <h3 className="venue-ranking-scope-heading">
        {t("analysis.venueRanking.todayGroupHeading")}
      </h3>
      <RankingTable
        title={t("analysis.venueRanking.stableTitle")}
        rows={ranking.stable}
        emptyMessage={t("analysis.venueRanking.notEnoughData")}
        valueHeader={t("analysis.venueRanking.avgPayoutHeader")}
        formatValue={(row) => `¥${Math.round(row.avg_payout).toLocaleString()}`}
      />
      <RankingTable
        title={t("analysis.venueRanking.roughTitle")}
        rows={ranking.rough}
        emptyMessage={t("analysis.venueRanking.notEnoughData")}
        valueHeader={t("analysis.venueRanking.avgPayoutHeader")}
        formatValue={(row) => `¥${Math.round(row.avg_payout).toLocaleString()}`}
      />
      <RankingTable
        title={t("analysis.venueRanking.nigeRateTitle")}
        rows={ranking.nigeRate}
        emptyMessage={t("analysis.venueRanking.notEnoughData")}
        valueHeader={t("analysis.venueRanking.nigeRateHeader")}
        formatValue={(row) => `${row.nige_rate.toFixed(1)}%`}
      />
      <RankingTable
        title={t("analysis.venueRanking.manshuTitle")}
        rows={ranking.manshu}
        emptyMessage={t("analysis.venueRanking.notEnoughData")}
        valueHeader={t("analysis.venueRanking.manshuRateHeader")}
        formatValue={(row) => `${row.manshu_rate.toFixed(1)}%`}
      />
      <p className="table-note">{t("analysis.venueRanking.note")}</p>
    </>
  );
}

// 全会場の1号艇の1着率（各会場のレース数で重みづけ）
const weightedMean = (rows) => {
  const races = rows.reduce((n, r) => n + r.race_count, 0);
  return races > 0
    ? rows.reduce((n, r) => n + r.first_win_rate * r.race_count, 0) / races
    : null;
};

function NinetyDayGroup({ firstWinRate }) {
  const { t } = useTranslation();
  const mean = weightedMean(firstWinRate);
  return (
    <>
      <h3 className="venue-ranking-scope-heading">
        {t("analysis.venueRanking.ninetyDayGroupHeading")}
      </h3>
      {firstWinRate.length === 0 ? (
        <div className="empty-state">{t("analysis.venueRanking.notEnoughData")}</div>
      ) : (
        <RateBars
          title={t("analysis.venueRanking.firstRateTitle")}
          rows={firstWinRate.map((row) => ({
            key: row.venue_code,
            label: t(`venues.${row.venue_code}`, String(row.venue_code)),
            pct: row.first_win_rate,
            den: row.race_count,
          }))}
          refPct={mean}
          refTick={t("analysis.venueRanking.meanTick", { pct: mean?.toFixed(1) })}
          refLabel={t("analysis.venueRanking.allVenueMean", { pct: mean?.toFixed(1) })}
          countLabel={(r) => t("analysis.venueGrade.raceCount", { n: r.den })}
          labelWidth="3.5rem"
          diverge
        />
      )}
      <p className="table-note">
        {t("analysis.venueRanking.firstWinRateNote")}
      </p>
    </>
  );
}

function VenueRankingChart() {
  const { t } = useTranslation();
  const [ranking, setRanking] = useState({
    stable: [],
    rough: [],
    nigeRate: [],
    manshu: [],
  });
  const [firstWinRate, setFirstWinRate] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const loadRanking = async () => {
      setLoading(true);
      setError(null);
      // allSettled: 1号艇勝率（日次バッチの保存値。BOA-303）の失敗が
      // 従来から安定していた本日限定の4指標まで道連れでエラー状態にしないよう、
      // 互いに独立して失敗を扱う
      const [todaysResult, firstWinRateResult] = await Promise.allSettled([
        getTodaysVenueRanking(5),
        getVenueFirstWinRateRanking(),
      ]);

      if (todaysResult.status === "fulfilled") {
        setRanking(todaysResult.value);
      } else {
        setError(todaysResult.reason?.message || t("analysis.dataLoadError"));
        console.error(
          "Failed to load today's venue ranking:",
          todaysResult.reason,
        );
      }

      if (firstWinRateResult.status === "fulfilled") {
        setFirstWinRate(firstWinRateResult.value);
      } else {
        console.error(
          "Failed to load venue first-win-rate ranking:",
          firstWinRateResult.reason,
        );
      }

      setLoading(false);
    };
    loadRanking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isEmpty =
    ranking.stable.length === 0 &&
    ranking.rough.length === 0 &&
    ranking.nigeRate.length === 0 &&
    ranking.manshu.length === 0 &&
    firstWinRate.length === 0;

  return (
    <div className="motor-condition-container">
      <h2>{t("analysis.venueRanking.title")}</h2>
      <p className="section-description">
        {t("analysis.venueRanking.description")}
      </p>

      {loading && <div className="loading-state">{t("analysis.loading")}</div>}
      {error && (
        <div className="error-state">
          {t("analysis.error", { message: error })}
        </div>
      )}

      {!loading && !error && isEmpty && (
        <div className="empty-state">{t("analysis.venueRanking.empty")}</div>
      )}

      {!loading && !error && !isEmpty && (
        <>
          <TodayGroup ranking={ranking} />

          <NinetyDayGroup firstWinRate={firstWinRate} />
        </>
      )}

      <p className="table-note">{t("analysis.venueRanking.note")}</p>
    </div>
  );
}

export default VenueRankingChart;
