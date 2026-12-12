/**
 * OutcomeDistributionTable - 出目分布テーブル
 * 会場別の3連単出現パターンを1着別に表示
 */
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { getOutcomeDistribution } from "../../services/venueQueries.js";
import TrifectaGroups, { TrifectaGroupsSkeleton } from "./TrifectaGrid";
import "./OutcomeDistributionTable.css";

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

// 読み込み中の場所取り。読み終わりと同じ形で場所を取り、下の説明の節を押し下げない（PC 幅の CLS、#4798 と同じ型）
function OutcomeDistributionLoading({
  selectedVenue,
  setSelectedVenue,
  topPatternLimit,
  setTopPatternsExpanded,
  setTopPatternLimit,
  t,
}) {
  return (
    <div className="outcome-distribution-container tfg-plain" aria-busy="true">
      <h2>{t("analysis.outcome.title")}</h2>
      <p className="section-description">{t("analysis.outcome.description")}</p>
      <VenueSelectControls
        selectedVenue={selectedVenue}
        setSelectedVenue={setSelectedVenue}
        t={t}
      />
      <div className="summary-info">
        <p>{t("analysis.loading")}</p>
      </div>
      <TopPatternsSection
        data={{}}
        loading
        topPatternsExpanded={false}
        setTopPatternsExpanded={setTopPatternsExpanded}
        topPatternLimit={topPatternLimit}
        setTopPatternLimit={setTopPatternLimit}
        t={t}
      />
      <TrifectaGroupsSkeleton
        heading={(firstBoat) => t("analysis.outcome.firstHeading", { n: firstBoat })}
        cornerLabel={t("analysis.gridCorner")}
        thirdLabel={t("analysis.gridThird")}
      />
      <p className="table-note" aria-hidden="true">
        &nbsp;
      </p>
    </div>
  );
}

function OutcomeDistributionTable({ initialVenueCode = null }) {
  const { t } = useTranslation();
  const [selectedVenue, setSelectedVenue] = useState(initialVenueCode || "03");
  const [outcomeData, setOutcomeData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // ランキングは艇をまたいだ順位を見る物として残すが、初めは畳んでマスを先に見せる（G4 T-01）
  const [topPatternsExpanded, setTopPatternsExpanded] = useState(false);
  const [topPatternLimit, setTopPatternLimit] = useState(10);

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        setError(null);
        const venueCode = parseInt(selectedVenue, 10);
        const data =
          await getOutcomeDistribution(venueCode);
        setOutcomeData(data);
      } catch (err) {
        setError(err.message || t("analysis.dataLoadError"));
        console.error("Failed to load outcome distribution:", err);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [selectedVenue]);

  if (loading) {
    const loadingProps = { selectedVenue, setSelectedVenue, topPatternLimit, setTopPatternsExpanded, setTopPatternLimit, t };
    return <OutcomeDistributionLoading {...loadingProps} />;
  }

  if (error) {
    return (
      <div className="outcome-distribution-container">
        <div className="error-state">
          {t("analysis.error", { message: error })}
        </div>
      </div>
    );
  }

  if (!outcomeData || !outcomeData.data) {
    return (
      <div className="outcome-distribution-container">
        <div className="empty-state">{t("analysis.outcome.empty")}</div>
      </div>
    );
  }

  const { venue_name, total_races, last_updated, data } = outcomeData;
  const venueLabel = t(`venues.${parseInt(selectedVenue, 10)}`, venue_name);

  return (
    <div className="outcome-distribution-container tfg-plain">
      <h2>{t("analysis.outcome.title")}</h2>
      <p className="section-description">{t("analysis.outcome.description")}</p>

      <VenueSelectControls
        selectedVenue={selectedVenue}
        setSelectedVenue={setSelectedVenue}
        t={t}
      />

      {total_races > 0 && (
        <SummaryInfo
          venueLabel={venueLabel}
          total_races={total_races}
          last_updated={last_updated}
          t={t}
        />
      )}

      <TopPatternsSection
        data={data}
        topPatternsExpanded={topPatternsExpanded}
        setTopPatternsExpanded={setTopPatternsExpanded}
        topPatternLimit={topPatternLimit}
        setTopPatternLimit={setTopPatternLimit}
        t={t}
      />

      <OutcomeTabs data={data} totalRaces={total_races} t={t} />

      <p className="table-note">
        {t("analysis.outcome.noteDenominator", {
          count: total_races.toLocaleString(),
        })}
      </p>
    </div>
  );
}

function VenueSelectControls({ selectedVenue, setSelectedVenue, t }) {
  return (
    <div className="controls-section">
      <label htmlFor="venue-select">{t("analysis.venueSelectLabel")}</label>
      <select
        id="venue-select"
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

function SummaryInfo({ venueLabel, total_races, last_updated, t }) {
  return (
    <div className="summary-info">
      <p>
        <strong>{venueLabel}</strong> -{" "}
        {t("analysis.outcome.summary", { count: total_races })}
        {last_updated && (
          <span className="update-date">
            {t("analysis.lastUpdated", { date: last_updated })}
          </span>
        )}
      </p>
    </div>
  );
}

function TopPatternsSection({
  data,
  topPatternsExpanded,
  setTopPatternsExpanded,
  topPatternLimit,
  setTopPatternLimit,
  t,
  loading = false,
}) {
  // loading: 読み込み中の場所取り。押しても見た目が変わらず、読み終わりに開いて伸びるので押せなくする（visual-designer 2026-12-12）
  return (
    <div className="top-patterns-section">
      <div className="top-patterns-header">
        <button
          className="expand-button"
          disabled={loading}
          onClick={() => setTopPatternsExpanded(!topPatternsExpanded)}
        >
          <span className="chevron">{topPatternsExpanded ? "▼" : "▶"}</span>
          <h3>{t("analysis.rankingTitle")}</h3>
        </button>
        <div className="limit-controls">
          <label>{t("analysis.limitLabel")}</label>
          {[10, 20, 50].map((limit) => (
            <button
              key={limit}
              className={`limit-button ${topPatternLimit === limit ? "active" : ""}`}
              disabled={loading}
              onClick={() => setTopPatternLimit(limit)}
            >
              Top {limit}
            </button>
          ))}
        </div>
      </div>

      {topPatternsExpanded && (
        <div className="table-wrapper">
          <TopPatternsTable data={data} topPatternLimit={topPatternLimit} t={t} />
        </div>
      )}
    </div>
  );
}

function TopPatternsTable({ data, topPatternLimit, t }) {
  const allPatterns = [];
  for (const firstBoat in data) {
    const patterns = data[firstBoat] || [];
    patterns.forEach((pattern) => {
      allPatterns.push({
        firstBoat: parseInt(firstBoat),
        secondBoat: pattern.second_boat,
        thirdBoat: pattern.third_boat,
        count: pattern.count,
        probability: pattern.probability,
        avg_payout: pattern.avg_payout,
      });
    });
  }
  allPatterns.sort((a, b) => b.probability - a.probability);
  const topPatterns = allPatterns.slice(0, topPatternLimit);

  return (
    <table className="top-patterns-table">
      <thead>
        <tr>
          <th>{t("analysis.rankHeader")}</th>
          <th>{t("analysis.trifectaHeader")}</th>
          <th>{t("analysis.countHeader")}</th>
          <th>{t("analysis.ratePctHeader")}</th>
          <th>{t("analysis.avgPayoutHeader")}</th>
        </tr>
      </thead>
      <tbody>
        {topPatterns.map((pattern, idx) => (
          <tr key={idx}>
            <td className="rank">{idx + 1}</td>
            <td className="trifecta">
              {pattern.firstBoat}-{pattern.secondBoat}-
              {pattern.thirdBoat}
            </td>
            <td className="count">{pattern.count}</td>
            <td className="probability">
              {pattern.probability.toFixed(1)}%
            </td>
            <td className="payout">
              {pattern.avg_payout
                ? `¥${pattern.avg_payout.toLocaleString()}`
                : "-"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}


// 1着の艇ごとの 2着×3着 のマス（G4 T-01、逃げ成功時 T-04 と同じ部品）。見出しの出現率の分母は全レース
// （1着の回数だけを見出しに出すと、その中の割合に読める。ファン評価 2026-11-25）
function OutcomeTabs({ data, totalRaces, t }) {
  return (
    <TrifectaGroups
      data={data}
      cornerLabel={t("analysis.gridCorner")}
      thirdLabel={t("analysis.gridThird")}
      heading={(firstBoat, races) => (
        <>
          {t("analysis.outcome.firstHeading", { n: firstBoat })}
          <span className="tfg-group-count">
            {t("analysis.outcome.firstCount", {
              total: totalRaces.toLocaleString(),
              wins: races.toLocaleString(),
            })}
          </span>
        </>
      )}
      emptyText={(boats) => boats.map((b) => t("analysis.boatN", { n: b })).join(t("listSeparator")) + ": " + t("analysis.noData")}
    />
  );
}

export default OutcomeDistributionTable;
