/**
 * TopStartChart - 枠番別トップスタート分析（BOA-154）
 * 会場別・枠番別に「そのレースで最速STを記録した確率」と
 * 「トップスタート時に実際に1着になった確率」を可視化する
 * 2つの率は母数が違う（参加した走／トップスタートの回数）ので、1つの縦棒の図に並べず2つの横棒に分ける。
 * トップスタート率には「6枠が同じなら 16.7%」の線、値の横に母数。件数の表は畳む（G4 T-25、plan.md §14）
 */
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import AnalysisVenueSelect from "./AnalysisVenueSelect";
import { STADIUM_NAMES } from "../../constants/index.js";
import { getTopStartStats } from "../../services/venueQueries2.js";
import BoatBadge from "../race/BoatBadge";
import RateBars from "./RateBars";
import TermHintButton from "../race/TermHintButton";
import "./WinningTechniqueChart.css";

const BOATS = [1, 2, 3, 4, 5, 6];

function StateBox({ className, children }) {
  return (
    <div className="winning-technique-container">
      <div className={className}>{children}</div>
    </div>
  );
}

function TopStartSummary({ venueLabel, data, t }) {
  return (
    <div className="summary-info">
      <p>
        <strong>{venueLabel}</strong> - {t("analysis.topStart.summary")}
        {data[0]?.last_updated && (
          <span className="update-date">
            {t("analysis.lastUpdated", { date: data[0].last_updated })}
          </span>
        )}
      </p>
    </div>
  );
}

// 6枠が同じ速さでトップスタートを取るなら 1/6
const EVEN_SHARE_PCT = 100 / 6;

function TopStartBars({ rows, t }) {
  const badge = (n) => <BoatBadge n={n} size="sm" />;
  const startRows = rows.map((r) => ({
    key: r.boat_number,
    label: badge(r.boat_number),
    pct: r.top_start_rate,
    num: r.top_start_count,
    den: r.race_count,
  }));
  const winRows = rows.map((r) => ({
    key: r.boat_number,
    label: badge(r.boat_number),
    pct: r.win_rate_when_top_start,
    num: r.win_count_when_top_start,
    den: r.top_start_count,
  }));
  const countLabel = (r) => t("analysis.topStart.countOf", { num: r.num, den: r.den });
  return (
    <div className="rb-pair">
      <RateBars
        title={t("analysis.topStart.topStartRate")}
        rows={startRows}
        refPct={EVEN_SHARE_PCT}
        refLabel={t("analysis.topStart.evenLine")}
        countLabel={countLabel}
        scaleMax={50}
      />
      <RateBars
        title={t("analysis.topStart.winWhenTopStart")}
        rows={winRows}
        countLabel={countLabel}
        scaleMax={100}
      />
    </div>
  );
}

function TopStartTable({ data, t }) {
  return (
    <div className="table-wrapper">
      <table className="winning-technique-table">
        <thead>
          <tr>
            <th>{t("analysis.laneHeader")}</th>
            <th>{t("analysis.topStart.participationsHeader")}</th>
            <th>{t("analysis.topStart.topStartCountHeader")}</th>
            <th>{t("analysis.topStart.topStartRateHeader")}</th>
            <th>{t("analysis.topStart.winWhenTopStartHeader")}</th>
          </tr>
        </thead>
        <tbody>
          {BOATS.map((boatNumber) =>
            data.find((row) => row.boat_number === boatNumber),
          )
            .filter(Boolean)
            .map((row) => (
              <tr key={row.boat_number}>
                <td className="boat-num">
                  {t("analysis.boatN", { n: row.boat_number })}
                </td>
                <td className="count">{row.race_count}</td>
                <td className="count">{row.top_start_count}</td>
                <td className="percentage">{row.top_start_rate.toFixed(2)}%</td>
                <td className="percentage">
                  {row.win_rate_when_top_start.toFixed(2)}%
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

function TopStartChart({ initialVenueCode = null }) {
  const { t } = useTranslation();
  const [selectedVenue, setSelectedVenue] = useState(
    initialVenueCode !== null
      ? String(initialVenueCode).padStart(2, "0")
      : "03",
  );
  const [statsData, setStatsData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        setError(null);
        const venueCode = parseInt(selectedVenue, 10);
        const data = await getTopStartStats(venueCode);
        setStatsData(data);
      } catch (err) {
        setError(err.message || t("analysis.dataLoadError"));
        console.error("Failed to load top start stats:", err);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [selectedVenue]);

  if (loading) {
    return (
      <StateBox className="loading-state">{t("analysis.loading")}</StateBox>
    );
  }

  if (error) {
    return (
      <StateBox className="error-state">
        {t("analysis.error", { message: error })}
      </StateBox>
    );
  }

  if (!statsData || !statsData.data || statsData.data.length === 0) {
    return (
      <StateBox className="empty-state">
        {t("analysis.topStart.empty")}
      </StateBox>
    );
  }

  const { data } = statsData;
  const venueName = STADIUM_NAMES[parseInt(selectedVenue, 10)];
  const venueLabel = t(`venues.${parseInt(selectedVenue, 10)}`, venueName);

  const rows = BOATS.map((boatNumber) =>
    data.find((row) => row.boat_number === boatNumber),
  ).filter(Boolean);

  return (
    <div className="winning-technique-container">
      <h2>{t("analysis.topStart.title")}</h2>
      <p className="section-description">
        {t("analysis.topStart.description")}
      </p>

      <AnalysisVenueSelect
        id="top-start-venue-select"
        value={selectedVenue}
        onChange={setSelectedVenue}
        t={t}
      />

      {venueName && (
        <TopStartSummary venueLabel={venueLabel} data={data} t={t} />
      )}

      <TopStartBars rows={rows} t={t} />

      <p className="table-note">
        {t("analysis.topStart.noteDef")}
        {/* 読み方（「先に出るだけで勝ちきれない」傾向）は画面に書かず「?」へ（plan.md §14） */}
        <TermHintButton termKey="topStartReading" />
      </p>

      <details className="wt-table-details">
        <summary>{t("analysis.wt.tableToggle", { rows: rows.length })}</summary>
        <TopStartTable data={data} t={t} />
      </details>
    </div>
  );
}

export default TopStartChart;
