/**
 * LosingTechniqueChart - 負け決まり手データ分析チャート（BOA-157）
 * 会場別・枠番別に「1着を逃した際、勝者がどの決まり手で勝ったか」を可視化する
 * 既存のWinningTechniqueChartと対になる「負け方」の分析
 * 棒は決まり手（T-02）と同じ行＝艇の横の100%積み上げにし、行の札に負けた走数（母数）を出す。
 * 件数の表は畳む（G4 T-03、plan.md §14: 値と母数を出す）
 */
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import AnalysisVenueSelect from "./AnalysisVenueSelect";
import { getLosingTechniqueStats } from "../../services/venueQueries2.js";
import { translateTechnique } from "../race/raceIndicators";
import TechniqueShareBars from "./TechniqueShareBars";
import TermHintButton from "../race/TermHintButton";
import "./WinningTechniqueChart.css";
import { sortTechniquesOfficial } from "../../utils/techniqueColors";

function useLosingStats(selectedVenue, t) {
  const [statsData, setStatsData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        setError(null);
        const venueCode = parseInt(selectedVenue, 10);
        const data =
          await getLosingTechniqueStats(venueCode);
        setStatsData(data);
      } catch (err) {
        setError(err.message || t("analysis.dataLoadError"));
        console.error("Failed to load losing technique stats:", err);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [selectedVenue]);

  return { statsData, loading, error };
}

function renderStateMessage(t, { loading, error, statsData }) {
  if (loading) {
    return (
      <div className="winning-technique-container">
        <div className="loading-state">{t("analysis.loading")}</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="winning-technique-container">
        <div className="error-state">
          {t("analysis.error", { message: error })}
        </div>
      </div>
    );
  }

  if (
    !statsData ||
    !statsData.data ||
    Object.keys(statsData.data).length === 0
  ) {
    return (
      <div className="winning-technique-container">
        <div className="empty-state">{t("analysis.lt.empty")}</div>
      </div>
    );
  }

  return null;
}

function buildAllTechniques(data) {
  return sortTechniquesOfficial([
    ...new Set(
      Object.values(data).flatMap((boat) =>
        boat.techniques.map((tech) => tech.technique),
      ),
    ),
  ]);
}

// 1着を逃した走が30未満の枠は、棒の中の文字を割合でなく回数にする（決まり手の T-02 と同じ線）
const SMALL_LOSS_COUNT = 30;

// dataKeyはDB値（日本語）のまま保つ。凡例・ツールチップの翻訳表示はBar側のname propで行う
// 行の札は「N号艇 M走」（M＝その枠が1着を逃した走数、内訳の母数）
function buildChartData(t, data, allTechniques) {
  return [1, 2, 3, 4, 5, 6]
    .filter((boatNumber) => data[boatNumber])
    .map((boatNumber) => {
      const losses = data[boatNumber].total_races;
      const row = {
        boat_number: t("analysis.lt.boatLosses", { n: boatNumber, count: losses }),
        small: losses < SMALL_LOSS_COUNT,
        counts: {},
      };
      allTechniques.forEach((technique) => {
        const match = data[boatNumber].techniques.find(
          (tech) => tech.technique === technique,
        );
        row[technique] = match ? match.percentage : 0;
        row.counts[technique] = match ? match.count : 0;
      });
      return row;
    });
}

function renderVenueSummary(t, venueLabel, last_updated) {
  return (
    <div className="summary-info">
      <p>
        <strong>{venueLabel}</strong> - {t("analysis.lt.summary")}
        {last_updated && (
          <span className="update-date">
            {t("analysis.lastUpdated", { date: last_updated })}
          </span>
        )}
      </p>
    </div>
  );
}

function renderTechniqueTable(t, data, techniqueLabel) {
  return (
    <div className="table-wrapper">
      <table className="winning-technique-table">
        <thead>
          <tr>
            <th>{t("analysis.laneHeader")}</th>
            <th>{t("analysis.techniqueHeader")}</th>
            <th>{t("analysis.countHeader")}</th>
            <th>{t("analysis.sharePctHeader")}</th>
          </tr>
        </thead>
        <tbody>
          {[1, 2, 3, 4, 5, 6]
            .filter((boatNumber) => data[boatNumber])
            .flatMap((boatNumber) =>
              data[boatNumber].techniques.map((tech, idx) => (
                <tr key={`${boatNumber}-${tech.technique}`}>
                  {idx === 0 && (
                    <td
                      rowSpan={data[boatNumber].techniques.length}
                      className="boat-num"
                    >
                      {t("analysis.boatN", { n: boatNumber })}
                    </td>
                  )}
                  <td>{techniqueLabel(tech.technique)}</td>
                  <td className="count">{tech.count}</td>
                  <td className="percentage">
                    {tech.percentage.toFixed(2)}%
                  </td>
                </tr>
              )),
            )}
        </tbody>
      </table>
    </div>
  );
}

function LosingTechniqueChart({ initialVenueCode = null }) {
  const { t } = useTranslation();
  const [selectedVenue, setSelectedVenue] = useState(
    initialVenueCode !== null
      ? String(initialVenueCode).padStart(2, "0")
      : "03",
  );
  const { statsData, loading, error } = useLosingStats(selectedVenue, t);

  const stateMessage = renderStateMessage(t, { loading, error, statsData });
  if (stateMessage) return stateMessage;

  const { venue_name, last_updated, data } = statsData;
  const venueLabel = t(`venues.${parseInt(selectedVenue, 10)}`, venue_name);

  // 決まり手はDB値（日本語）のまま集計し、表示時のみ翻訳する
  const techniqueLabel = (name) => translateTechnique(t, name);

  const allTechniques = buildAllTechniques(data);
  const chartData = buildChartData(t, data, allTechniques);
  const tableRows = Object.values(data).reduce((n, boat) => n + boat.techniques.length, 0);

  return (
    <div className="winning-technique-container">
      <h2>{t("analysis.lt.title")}</h2>
      <p className="section-description">{t("analysis.lt.description")}</p>

      <AnalysisVenueSelect
        id="losing-venue-select"
        value={selectedVenue}
        onChange={setSelectedVenue}
        t={t}
      />

      {venue_name && renderVenueSummary(t, venueLabel, last_updated)}

      <p className="wt-base">
        {t("analysis.lt.base")}
        {/* 読み方（「1号艇は負ける時、差される割合が高い」等）は画面に書かず「?」へ（plan.md §14） */}
        <TermHintButton termKey="losingReading" />
      </p>
      <TechniqueShareBars
        chartData={chartData}
        allTechniques={allTechniques}
        techniqueLabel={techniqueLabel}
        t={t}
      />

      <details className="wt-table-details">
        <summary>{t("analysis.wt.tableToggle", { rows: tableRows })}</summary>
        {renderTechniqueTable(t, data, techniqueLabel)}
      </details>
    </div>
  );
}

export default LosingTechniqueChart;
