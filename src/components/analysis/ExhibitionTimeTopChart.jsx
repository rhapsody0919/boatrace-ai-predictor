/**
 * ExhibitionTimeTopChart - 展示タイム最速艇の1着転換率分析（BOA-160）
 * 会場別・枠番別に「そのレースで展示タイムが最速だった確率」と
 * 「展示タイム最速時に実際に1着になれた確率」を可視化する
 * 2つの率は母数が違う（参加した走／最速の回数）ので、トップスタート（T-25）と同じく2つの横棒に分ける。
 * 最速率には「6枠が同じなら 16.7%」の線、値の横に母数。件数の表は畳む（G4 T-26、plan.md §14）
 */
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { getExhibitionTimeTopStats } from "../../services/venueQueries3.js";
import BoatBadge from "../race/BoatBadge";
import RateBars from "./RateBars";
import TermHintButton from "../race/TermHintButton";
import "./WinningTechniqueChart.css";

const VENUES = [
  { code: "01", name: "桐生" },
  { code: "02", name: "戸田" },
  { code: "03", name: "江戸川" },
  { code: "04", name: "平和島" },
  { code: "05", name: "多摩川" },
  { code: "06", name: "浜名湖" },
  { code: "07", name: "蒲郡" },
  { code: "08", name: "常滑" },
  { code: "09", name: "津" },
  { code: "10", name: "三国" },
  { code: "11", name: "びわこ" },
  { code: "12", name: "住之江" },
  { code: "13", name: "尼崎" },
  { code: "14", name: "鳴門" },
  { code: "15", name: "丸亀" },
  { code: "16", name: "児島" },
  { code: "17", name: "宮島" },
  { code: "18", name: "徳山" },
  { code: "19", name: "下関" },
  { code: "20", name: "若松" },
  { code: "21", name: "芦屋" },
  { code: "22", name: "福岡" },
  { code: "23", name: "唐津" },
  { code: "24", name: "大村" },
];

function ExhibitionTimeTopChart({ initialVenueCode = null }) {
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
        const data = await getExhibitionTimeTopStats(venueCode);
        setStatsData(data);
      } catch (err) {
        setError(err.message || t("analysis.dataLoadError"));
        console.error("Failed to load exhibition time top stats:", err);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [selectedVenue]);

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

  if (!statsData || !statsData.data || statsData.data.length === 0) {
    return (
      <div className="winning-technique-container">
        <div className="empty-state">{t("analysis.exTop.empty")}</div>
      </div>
    );
  }

  return (
    <ExTopContent
      data={statsData.data}
      selectedVenue={selectedVenue}
      setSelectedVenue={setSelectedVenue}
      t={t}
    />
  );
}

function ExTopControls({ selectedVenue, setSelectedVenue, t }) {
  return (
    <div className="controls-section">
      <label htmlFor="exhibition-time-venue-select">
        {t("analysis.venueSelectLabel")}
      </label>
      <select
        id="exhibition-time-venue-select"
        value={selectedVenue}
        onChange={(e) => setSelectedVenue(e.target.value)}
        className="venue-select"
      >
        {VENUES.map((venue) => (
          <option key={venue.code} value={venue.code}>
            {t(`venues.${parseInt(venue.code, 10)}`, venue.name)}
          </option>
        ))}
      </select>
    </div>
  );
}

function ExTopSummary({ venueLabel, data, t }) {
  return (
    <div className="summary-info">
      <p>
        <strong>{venueLabel}</strong> - {t("analysis.exTop.summary")}
        {data[0]?.last_updated && (
          <span className="update-date">
            {t("analysis.lastUpdated", { date: data[0].last_updated })}
          </span>
        )}
      </p>
    </div>
  );
}

// 6枠が同じ速さなら展示タイム最速は 1/6
const EVEN_SHARE_PCT = 100 / 6;

function ExTopBars({ rows, t }) {
  const badge = (n) => <BoatBadge n={n} size="sm" />;
  const fastRows = rows.map((r) => ({
    key: r.boat_number,
    label: badge(r.boat_number),
    pct: r.fastest_rate,
    num: r.fastest_count,
    den: r.race_count,
  }));
  const winRows = rows.map((r) => ({
    key: r.boat_number,
    label: badge(r.boat_number),
    pct: r.win_rate_when_fastest,
    num: r.win_count_when_fastest,
    den: r.fastest_count,
  }));
  const countLabel = (r) => t("analysis.topStart.countOf", { num: r.num, den: r.den });
  return (
    <div className="rb-pair">
      <RateBars
        title={t("analysis.exTop.fastestRate")}
        rows={fastRows}
        refPct={EVEN_SHARE_PCT}
        refLabel={t("analysis.exTop.evenLine")}
        countLabel={countLabel}
        scaleMax={50}
      />
      <RateBars
        title={t("analysis.exTop.winWhenFastest")}
        rows={winRows}
        countLabel={countLabel}
        scaleMax={100}
      />
    </div>
  );
}

function ExTopTable({ data, t }) {
  return (
    <div className="table-wrapper">
      <table className="winning-technique-table">
        <thead>
          <tr>
            <th>{t("analysis.laneHeader")}</th>
            <th>{t("analysis.exTop.participationsHeader")}</th>
            <th>{t("analysis.exTop.fastestCountHeader")}</th>
            <th>{t("analysis.exTop.fastestRateHeader")}</th>
            <th>{t("analysis.exTop.winWhenFastestHeader")}</th>
          </tr>
        </thead>
        <tbody>
          {[1, 2, 3, 4, 5, 6]
            .map((boatNumber) =>
              data.find((row) => row.boat_number === boatNumber),
            )
            .filter(Boolean)
            .map((row) => (
              <tr key={row.boat_number}>
                <td className="boat-num">
                  {t("analysis.boatN", { n: row.boat_number })}
                </td>
                <td className="count">{row.race_count}</td>
                <td className="count">{row.fastest_count}</td>
                <td className="percentage">{row.fastest_rate.toFixed(2)}%</td>
                <td className="percentage">
                  {row.win_rate_when_fastest.toFixed(2)}%
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

function ExTopContent({ data, selectedVenue, setSelectedVenue, t }) {
  const venueName = VENUES.find((v) => v.code === selectedVenue)?.name;
  const venueLabel = t(`venues.${parseInt(selectedVenue, 10)}`, venueName);

  const rows = [1, 2, 3, 4, 5, 6]
    .map((boatNumber) => data.find((row) => row.boat_number === boatNumber))
    .filter(Boolean);

  return (
    <div className="winning-technique-container">
      <h2>{t("analysis.exTop.title")}</h2>
      <p className="section-description">{t("analysis.exTop.description")}</p>

      <ExTopControls
        selectedVenue={selectedVenue}
        setSelectedVenue={setSelectedVenue}
        t={t}
      />

      {venueName && <ExTopSummary venueLabel={venueLabel} data={data} t={t} />}

      <ExTopBars rows={rows} t={t} />

      <p className="table-note">
        {t("analysis.exTop.noteDef")}
        {/* 読み方（「展示は速いが本番で勝ちきれない」傾向）は画面に書かず「?」へ（plan.md §14） */}
        <TermHintButton termKey="exTopReading" />
      </p>

      <details className="wt-table-details">
        <summary>{t("analysis.wt.tableToggle", { rows: rows.length })}</summary>
        <ExTopTable data={data} t={t} />
      </details>
    </div>
  );
}

export default ExhibitionTimeTopChart;
