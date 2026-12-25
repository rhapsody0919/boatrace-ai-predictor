/**
 * StPredictabilityChart - 展示ST/本番STのズレ（BOA-153）
 * 本日開催中の会場・レースを選ぶと、そのレースに出走する6選手について
 * 展示STと本番STがどれくらいズレる傾向にあるか（過去実績）を表示する。
 * ズレが小さいほど「展示STが本番の参考になる=安定」という指標。
 * 気になる選手は節を問わず過去レースごとのズレ推移にドリルダウンできる。
 * 推移は1走ごとに展示ST と本番ST の2点を棒で結ぶ（T-24、オーナー 2026-12-03 承認、StRunsDumbbell）。
 * 前の「ズレ」の日平均の線は、元の2つの値とどちらが早かったかを消していた
 */
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { getRaceStPredictabilityBreakdown } from "../../services/raceQueries.js";
import { getStRuns } from "../../services/racerQueries8.js";
import { STADIUM_NAMES as VENUE_NAMES } from "../../constants";
import { useVenueRaceSelector } from "../../hooks/useVenueRaceSelector";
import StRunsDumbbell from "./StRunsDumbbell";
import { NARROW_CHART_RUNS } from "../racer/racerPerformanceView.js";
import { bestOf } from "../../utils/bestOf";
import { formatExhibitionSt } from "../../utils/formatters";
import DrillDownHeader from "./DrillDownHeader";
import HorizontalScrollButtons from "../common/HorizontalScrollButtons";
import { useHorizontalScrollHint } from "../../hooks/useHorizontalScrollHint";
import "./MotorConditionChart.css";

function StPredVenueRaceControls({
  venues,
  loading,
  selectedVenue,
  setSelectedVenue,
  races,
  selectedRace,
  setSelectedRace,
  t,
}) {
  return venues.length === 0 && !loading ? (
    <div className="empty-state">{t("analysis.noRacesToday")}</div>
  ) : (
    <div className="controls-section">
      <label htmlFor="st-venue-select">
        {t("analysis.venueSelectTodayLabel")}
      </label>
      <select
        id="st-venue-select"
        value={selectedVenue ?? ""}
        onChange={(e) => setSelectedVenue(parseInt(e.target.value, 10))}
        className="venue-select"
      >
        {venues.map((v) => (
          <option key={v} value={v}>
            {t(`venues.${v}`, VENUE_NAMES[v] || String(v))}
          </option>
        ))}
      </select>

      {races.length > 0 && (
        <>
          <label htmlFor="st-race-select">
            {t("analysis.raceSelectLabel")}
          </label>
          <select
            id="st-race-select"
            value={selectedRace ?? ""}
            onChange={(e) => setSelectedRace(e.target.value)}
            className="venue-select"
          >
            {races.map((r) => (
              <option key={r.race_id} value={r.race_id}>
                {t("analysis.raceOption", {
                  number: r.race_number,
                  time: r.start_time?.slice(0, 5),
                })}
              </option>
            ))}
          </select>
        </>
      )}
    </div>
  );
}

function StPredBreakdownRow({ row, bestDeviationBoats, setDrillDownRacer, t }) {
  return (
    <tr
      className={`motor-ranking-row ${row.racer_id === null ? "non-clickable-row" : ""}`}
      onClick={() => row.racer_id !== null && setDrillDownRacer(row.racer_id)}
    >
      <td className="rank">{row.boat_number}</td>
      <td translate="no">{row.player_name?.replace(/\s+/g, "")}</td>
      <td className="rate">
        {/* 展示のフライング・出遅れは公式の表記（F.01 等）で出す（BOA-759） */}
        {formatExhibitionSt(row.exhibition_st, row.exhibition_start_flag) ??
          t("analysis.notMeasured")}
      </td>
      {/* 最良は行全体ではなく、比べている値（平均ズレ）のセルに金枠（R1） */}
      <td
        className={`rate${bestDeviationBoats.has(row.boat_number) ? " ind-best" : ""}`}
      >
        {row.avg_deviation !== null
          ? row.avg_deviation.toFixed(3)
          : t("analysis.noData")}
      </td>
      <td className="rate">{row.sample_count}</td>
    </tr>
  );
}

function StPredBreakdownTable({
  breakdown,
  bestDeviationBoats,
  setDrillDownRacer,
  t,
}) {
  // 375px では右の「サンプル数」の列が黙って切れていた。枠番の列を固定し、続きの手がかりを出す
  const {
    ref: scrollRef,
    hasMore,
    hasLess,
    update: updateScroll,
    scrollRight,
    scrollLeft,
  } = useHorizontalScrollHint([breakdown.length]);
  return (
    <div
      className={`table-wrapper hscroll-hint st-pred-hint${hasMore ? " has-more" : ""}`}
    >
      <HorizontalScrollButtons
        hasMore={hasMore}
        hasLess={hasLess}
        onMore={scrollRight}
        onLess={scrollLeft}
      />
      <div className="table-scroll" ref={scrollRef} onScroll={updateScroll}>
        <table className="motor-ranking-table st-pred-table">
          <thead>
            <tr>
              <th>{t("analysis.laneHeader")}</th>
              <th>{t("table.playerName")}</th>
              <th>{t("analysis.st.todayStHeader")}</th>
              <th>{t("analysis.st.avgDevHeader")}</th>
              <th>{t("analysis.sampleCountHeader")}</th>
            </tr>
          </thead>
          <tbody>
            {breakdown.map((row) => (
              <StPredBreakdownRow
                key={row.boat_number}
                row={row}
                bestDeviationBoats={bestDeviationBoats}
                setDrillDownRacer={setDrillDownRacer}
                t={t}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StPredDrillDown({
  drillDownRacer,
  drillDownRacerName,
  setDrillDownRacer,
  runs: allRuns,
  raceId,
  t,
}) {
  // 表の「過去の平均ズレ」と同じく、選んだレースより前の走だけ。スマホ幅は直近50走（選手ページの P-31 と同じ）
  const runs = allRuns.filter((r) => r.raceId < raceId);
  const narrow = window.matchMedia?.("(max-width: 600px)").matches ?? false;
  const shown = narrow ? runs.slice(-NARROW_CHART_RUNS) : runs;
  return (
    <>
      <DrillDownHeader
        onBack={() => setDrillDownRacer(null)}
        backLabel={t("analysis.backToList")}
        heading={t("analysis.st.trendHeading", {
          name: drillDownRacerName?.replace(/\s+/g, ""),
        })}
        racerId={drillDownRacer}
        racerLinkLabel={t("analysis.racerPageLink")}
      />

      {shown.length > 0 ? (
        <StRunsDumbbell runs={shown} />
      ) : (
        <div className="empty-state">{t("analysis.racerTrendEmpty")}</div>
      )}
    </>
  );
}

async function loadBreakdown({
  selectedRace,
  setLoading,
  setError,
  setDrillDownRacer,
  setBreakdown,
  t,
}) {
  try {
    setLoading(true);
    setError(null);
    setDrillDownRacer(null);
    const data = await getRaceStPredictabilityBreakdown(selectedRace);
    setBreakdown(data);
  } catch (err) {
    setError(err.message || t("analysis.dataLoadError"));
    console.error("Failed to load race ST predictability breakdown:", err);
  } finally {
    setLoading(false);
  }
}

async function loadTrend({
  drillDownRacer,
  raceId,
  setLoading,
  setError,
  setTrendData,
  t,
}) {
  try {
    setLoading(true);
    setError(null);
    const data = await getStRuns(drillDownRacer, raceId);
    setTrendData(data);
  } catch (err) {
    setError(err.message || t("analysis.dataLoadError"));
    console.error("Failed to load ST deviation trend:", err);
  } finally {
    setLoading(false);
  }
}

// ズレが最も小さい艇（同値は全部）。表示と同じ小数3桁で比べる（R1）
function bestBoatsOf(breakdown) {
  return bestOf(
    breakdown.map((r) => ({ boat: r.boat_number, value: r.avg_deviation })),
    "min",
    { digits: 3 },
  );
}

function racerNameOf(breakdown, drillDownRacer) {
  return breakdown.find((r) => r.racer_id === drillDownRacer)?.player_name;
}

function StPredHeading({ t }) {
  return (
    <>
      <h2>{t("analysis.st.title")}</h2>
      <p className="section-description">{t("analysis.st.description")}</p>
    </>
  );
}

function StPredictabilityChart({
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

  const [breakdown, setBreakdown] = useState([]);
  const [drillDownRacer, setDrillDownRacer] = useState(null);
  const [trendData, setTrendData] = useState([]);

  useEffect(() => {
    if (selectedRace === null) return;
    loadBreakdown({
      selectedRace,
      setLoading,
      setError,
      setDrillDownRacer,
      setBreakdown,
      t,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRace]);

  useEffect(() => {
    if (drillDownRacer === null) return;
    loadTrend({ drillDownRacer, raceId: selectedRace, setLoading, setError, setTrendData, t });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drillDownRacer]);

  const bestDeviationBoats = bestBoatsOf(breakdown);

  const drillDownRacerName = racerNameOf(breakdown, drillDownRacer);

  return (
    <div className="motor-condition-container">
      {!embedded && <StPredHeading t={t} />}

      {!embedded && (
        <StPredVenueRaceControls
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

      {!loading &&
        !error &&
        drillDownRacer === null &&
        breakdown.length > 0 && (
          <StPredBreakdownTable
            breakdown={breakdown}
            bestDeviationBoats={bestDeviationBoats}
            setDrillDownRacer={setDrillDownRacer}
            t={t}
          />
        )}

      {!loading && !error && drillDownRacer !== null && (
        <StPredDrillDown
          drillDownRacer={drillDownRacer}
          drillDownRacerName={drillDownRacerName}
          setDrillDownRacer={setDrillDownRacer}
          runs={trendData}
          raceId={selectedRace}
          t={t}
        />
      )}

      <p className="table-note">{t("analysis.st.note")}</p>
    </div>
  );
}

export default StPredictabilityChart;
