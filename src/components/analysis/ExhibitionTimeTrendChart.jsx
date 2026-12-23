/**
 * ExhibitionTimeTrendChart - 選手別展示タイム推移（BOA-164）
 * 本日開催中の会場・レースを選ぶと、そのレースに出走する6選手について
 * 展示タイム（周回展示の2周目の150mのタイム）が過去90日間でどう推移しているかを表示する。
 * 「展示タイム最速艇の1着転換率」（会場・枠番単位）とは異なり、選手個人単位の推移を見る機能。
 * 推移は1走1点（T-27、オーナー 2026-12-03 承認）。選手ページの展示タイムの推移（P-31）と同じ部品 RacerRunTrend で描く。
 * 日平均の線は同じ日の別の会場の走を混ぜ、押してもどの走か分からなかった
 */
import { Link } from "react-router-dom";
import { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { getRaceExhibitionTimeBreakdown } from "../../services/raceQueries2.js";
import { getExhibitionTimeRuns } from "../../services/racerQueries8.js";
import { STADIUM_NAMES as VENUE_NAMES } from "../../constants";
import { useVenueRaceSelector } from "../../hooks/useVenueRaceSelector";
import RacerRunTrend from "../racer/RacerRunTrend";
import { NARROW_CHART_RUNS } from "../racer/racerPerformanceView.js";
import { bestOf } from "../../utils/bestOf";
import { tierRatesOf } from "../../pure/exhibitionReliability.js";
import TermHintButton from "../race/TermHintButton";
import ExTrendStGap from "./ExTrendStGap";
import DrillDownHeader from "./DrillDownHeader";
import "./MotorConditionChart.css";
import "../racer/RacerPerformanceStats.css";

function ExTrendVenueRaceControls({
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
      <label htmlFor="extrend-venue-select">
        {t("analysis.venueSelectTodayLabel")}
      </label>
      <select
        id="extrend-venue-select"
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
          <label htmlFor="extrend-race-select">
            {t("analysis.raceSelectLabel")}
          </label>
          <select
            id="extrend-race-select"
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

function ExTrendBreakdownRow({ row, bestAvgTimeBoats, setDrillDownRacer, t }) {
  return (
    <tr
      className={`motor-ranking-row ${row.racer_id === null ? "non-clickable-row" : ""}`}
      onClick={() => row.racer_id !== null && setDrillDownRacer(row.racer_id)}
    >
      <td className="rank">{row.boat_number}</td>
      <td translate="no">{row.player_name?.replace(/\s+/g, "")}</td>
      <td className="rate">
        {row.exhibition_time !== null
          ? row.exhibition_time.toFixed(2)
          : t("analysis.notMeasured")}
      </td>
      {/* 最良は行全体ではなく、比べている値（平均展示）のセルに金枠（R1） */}
      <td
        className={`rate${bestAvgTimeBoats.has(row.boat_number) ? " ind-best" : ""}`}
      >
        {row.avg_exhibition_time !== null
          ? row.avg_exhibition_time.toFixed(2)
          : t("analysis.noData")}
      </td>
      <td className="rate">{row.sample_count}</td>
    </tr>
  );
}

function ExTrendBreakdownTable({
  breakdown,
  bestAvgTimeBoats,
  setDrillDownRacer,
  t,
}) {
  return (
    <>
      <div className="table-wrapper">
        <table className="motor-ranking-table">
          <thead>
            <tr>
              <th>{t("analysis.laneHeader")}</th>
              <th>{t("table.playerName")}</th>
              <th>{t("analysis.exTrend.todayTimeHeader")}</th>
              <th>{t("analysis.exTrend.avgTimeHeader")}</th>
              <th>{t("analysis.sampleCountHeader")}</th>
            </tr>
          </thead>
          <tbody>
            {breakdown.map((row) => (
              <ExTrendBreakdownRow
                key={row.boat_number}
                row={row}
                bestAvgTimeBoats={bestAvgTimeBoats}
                setDrillDownRacer={setDrillDownRacer}
                t={t}
              />
            ))}
          </tbody>
        </table>
      </div>
      {/* 表の行の読み方なので、表を出している間だけ（図を開いた後は表が無い。ファン評価 12/3） */}
      <p className="table-note">
        {t("analysis.exTrend.noteShort")}
        {/* ハイライトの意味と会場差は「?」の中（オーナー 2026-12-23「長い説明は1行＋「?」」） */}
        <TermHintButton termKey="exTrendTable" />
      </p>
    </>
  );
}

// 展示の順位が上位（1〜2位）・下位（5〜6位）だった走の3着以内（◯走中◯回）。比べる相手（全国の同じ順位）は測るまで出さない
function ExTrendReliability({ runs, t }) {
  const tiers = tierRatesOf(runs);
  const cell = (tier) =>
    tier.rate === null
      ? t("analysis.exTrend.reliabilityRunsOnly", { n: tier.n })
      : t("analysis.exTrend.reliabilityValue", { pct: Math.round(tier.rate * 100), in3: tier.in3, n: tier.n });
  return (
    <>
      <p className="racer-run-finish-note">{t("analysis.exTrend.finishNote")}</p>
      <dl className="racer-run-reliability">
        <dt>
          {t("beforeInfo.rowReliabilityUpper")}
          <TermHintButton termKey="exReliabilityUpper" />
        </dt>
        <dd>{cell(tiers.upper)}</dd>
        <dt>
          {t("beforeInfo.rowReliabilityLower")}
          <TermHintButton termKey="exReliabilityLower" />
        </dt>
        <dd>{cell(tiers.lower)}</dd>
      </dl>
    </>
  );
}

function ExTrendDrillDown({
  drillDownRacer,
  drillDownRacerName,
  setDrillDownRacer,
  runs: allRuns,
  raceId,
  fromRace,
  t,
}) {
  // 表の「過去の平均展示タイム」と同じく、選んだレースより前の走だけ（展示の後に開いても当日の走を混ぜない）
  const runs = allRuns.filter((r) => r.raceId < raceId);
  // 点線は90日の全走の平均（推移の点と同じ走が母数）。スマホ幅は直近50走だけ描き、平均は変えない（選手ページの P-31 と同じ）
  const narrow = window.matchMedia?.("(max-width: 600px)").matches ?? false;
  const shown = narrow ? runs.slice(-NARROW_CHART_RUNS) : runs;
  const avg =
    runs.length > 0
      ? runs.reduce((a, r) => a + r.exhibitionTime, 0) / runs.length
      : null;
  return (
    <>
      {/* 直前情報の「推移›」から来たときだけ、元のレースの直前情報タブへ戻る入口を置く（段4b の続き） */}
      {fromRace && (
        <Link className="racer-page-link ex-trend-back-to-race" to={`/race/${raceId}?tab=beforeInfo`}>
          {t("analysis.exTrend.backToRace")}
        </Link>
      )}
      <DrillDownHeader
        onBack={() => setDrillDownRacer(null)}
        backLabel={t("analysis.backToList")}
        heading={t("analysis.racerTrendHeading", {
          name: drillDownRacerName?.replace(/\s+/g, ""),
        })}
        racerId={drillDownRacer}
        racerLinkLabel={t("analysis.racerPageLink")}
      />

      {runs.length > 0 ? (
        <RacerRunTrend
          rows={shown.map((r) => ({
            raceKey: r.raceId,
            avg_exhibition_time: r.exhibitionTime,
            run: r,
          }))}
          metric="exhibition"
          finishDots
          label={t("analysis.exTrend.legend")}
          lines={[
            {
              value: avg,
              text: t("wakuInfo.sixBoat.avg", { value: avg?.toFixed(2) }),
              sub: t("analysis.motor.genTrend.runs", { n: runs.length }),
              cls: "avg",
            },
          ]}
        />
      ) : (
        <div className="empty-state">{t("analysis.racerTrendEmpty")}</div>
      )}
      {runs.length > 0 && <ExTrendReliability runs={runs} t={t} />}
      <ExTrendStGap racerId={drillDownRacer} raceId={raceId} />
    </>
  );
}

async function loadBreakdown({
  selectedRace,
  setLoading,
  setError,
  setDrillDownRacer,
  setBreakdown,
  firstRacer,
  t,
}) {
  try {
    setLoading(true);
    setError(null);
    setDrillDownRacer(null);
    const data = await getRaceExhibitionTimeBreakdown(selectedRace);
    setBreakdown(data);
    // 直前情報の「推移›」から来たときは、最初のレースの読み込み後にその選手の推移を開く（1回だけ）
    const racer = firstRacer?.current;
    if (racer != null && data.some((r) => r.racer_id === racer)) setDrillDownRacer(racer);
    if (firstRacer) firstRacer.current = null;
  } catch (err) {
    setError(err.message || t("analysis.dataLoadError"));
    console.error("Failed to load race exhibition time breakdown:", err);
  } finally {
    setLoading(false);
  }
}

async function loadTrend({
  drillDownRacer,
  setLoading,
  setError,
  setTrendData,
  t,
}) {
  try {
    setLoading(true);
    setError(null);
    const data = await getExhibitionTimeRuns(drillDownRacer);
    setTrendData(data);
  } catch (err) {
    setError(err.message || t("analysis.dataLoadError"));
    console.error("Failed to load exhibition time trend:", err);
  } finally {
    setLoading(false);
  }
}

// 平均展示が最も速い艇（同値は全部）。表示と同じ小数2桁で比べる（R1）
function bestBoatsOf(breakdown) {
  return bestOf(
    breakdown.map((r) => ({
      boat: r.boat_number,
      value: r.avg_exhibition_time,
    })),
    "min",
    { digits: 2 },
  );
}

function racerNameOf(breakdown, drillDownRacer) {
  return breakdown.find((r) => r.racer_id === drillDownRacer)?.player_name;
}

function ExTrendHeading({ t }) {
  return (
    <>
      <h2>{t("analysis.exTrend.title")}</h2>
      <p className="section-description">{t("analysis.exTrend.description")}</p>
    </>
  );
}

// 読み込み・失敗でないときの本体: 6艇の表か、選んだ選手の推移
function ExTrendContent({ drillDownRacer, breakdown, bestAvgTimeBoats, setDrillDownRacer, ...drill }) {
  if (drillDownRacer !== null)
    return <ExTrendDrillDown drillDownRacer={drillDownRacer} setDrillDownRacer={setDrillDownRacer} {...drill} />;
  return breakdown.length > 0 ? (
    <ExTrendBreakdownTable
      breakdown={breakdown}
      bestAvgTimeBoats={bestAvgTimeBoats}
      setDrillDownRacer={setDrillDownRacer}
      t={drill.t}
    />
  ) : null;
}

function ExhibitionTimeTrendChart({
  initialVenueCode,
  initialRaceId,
  initialRacerId,
  embedded = false,
}) {
  const { t } = useTranslation();
  const firstRacer = useRef(initialRacerId);
  const fromRace = initialRacerId != null && initialRaceId != null;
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
      firstRacer,
      t,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRace]);

  useEffect(() => {
    if (drillDownRacer === null) return;
    loadTrend({ drillDownRacer, setLoading, setError, setTrendData, t });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drillDownRacer]);

  const bestAvgTimeBoats = bestBoatsOf(breakdown);

  const drillDownRacerName = racerNameOf(breakdown, drillDownRacer);

  return (
    <div className="motor-condition-container">
      {!embedded && <ExTrendHeading t={t} />}

      {!embedded && (
        <ExTrendVenueRaceControls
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

      {!loading && !error && (
        <ExTrendContent
          drillDownRacer={drillDownRacer}
          drillDownRacerName={drillDownRacerName}
          setDrillDownRacer={setDrillDownRacer}
          breakdown={breakdown}
          bestAvgTimeBoats={bestAvgTimeBoats}
          runs={trendData}
          raceId={selectedRace}
          fromRace={fromRace}
          t={t}
        />
      )}
    </div>
  );
}

export default ExhibitionTimeTrendChart;
