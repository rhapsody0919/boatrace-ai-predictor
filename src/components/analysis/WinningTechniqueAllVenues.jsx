/**
 * 決まり手タブ（?tab=technique）。上の切り替えで「1会場の艇番ごと」（WinningTechniqueChart、既定）と
 * 「全会場を並べる」（艇番を1つ選び、行＝会場の100%積み上げ棒）を出し分ける。
 * 全会場の数字は会場1つの取得 getWinningTechniqueStats を24会場ぶん呼んだ物で、棒は同じ percentage（同じ数字になる）。
 * 並びの既定は、選んだ艇番で24会場を足して一番多い決まり手の割合の高い順。1着が30回未満の会場は回数で書き、下にまとめる
 */
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { getWinningTechniqueStats } from "../../services/venueQueries.js";
import { laneTechniqueRows, sortLaneRows, topTechnique } from "../../pure/laneTechniqueAcrossVenues.js";
import { sortTechniquesOfficial } from "../../utils/techniqueColors";
import { translateTechnique } from "../race/raceIndicators";
import InlineFetchError from "../InlineFetchError";
import TechniqueShareBars from "./TechniqueShareBars";
import WinningTechniqueChart from "./WinningTechniqueChart";
import "./WinningTechniqueAllVenues.css";

const VENUE_CODES = Array.from({ length: 24 }, (_, i) => i + 1);
const LANES = [1, 2, 3, 4, 5, 6];
const VENUE_ORDER = "venue";

// 24会場の決まり手（会場ごとの取得は30分キャッシュされ、会場1つの表示と共用）。1会場でも失敗したら全体を失敗にする
function useAllVenuesStats() {
  const [venues, setVenues] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let alive = true;
    Promise.all(VENUE_CODES.map((code) => getWinningTechniqueStats(code)))
      .then((list) => {
        if (!alive) return;
        const byVenue = {};
        list.forEach((stats, i) => (byVenue[VENUE_CODES[i]] = stats.data));
        const dates = list.map((stats) => stats.last_updated).filter(Boolean).sort();
        setVenues(byVenue);
        setLastUpdated(dates.at(-1) ?? null);
      })
      .catch((err) => {
        console.error("Failed to load all venues winning technique stats:", err);
        if (alive) setError(err);
      });
    return () => {
      alive = false;
    };
  }, [reloadKey]);
  const retry = useCallback(() => {
    setError(null);
    setReloadKey((k) => k + 1);
  }, []);
  return { venues, lastUpdated, error, retry };
}

function AllVenuesView({ t }) {
  const { venues, lastUpdated, error, retry } = useAllVenuesStats();
  const [lane, setLane] = useState(4);
  // null は「その艇番で一番多い決まり手の順」（艇番を変えると既定に戻す）
  const [sortKey, setSortKey] = useState(null);
  const a = (key, opts) => t(`analysis.wt.allVenues.${key}`, opts);
  const techniqueLabel = (name) => translateTechnique(t, name);

  const rows = venues ? laneTechniqueRows(venues, lane) : [];
  const allTechniques = sortTechniquesOfficial([...new Set(rows.flatMap((row) => Object.keys(row.shares)))]);
  const top = topTechnique(rows, allTechniques);
  // 全会場が1着30回未満なら割合で並べない（sortLaneRows は小さい会場を並べ替えない）ので、並びは場コード順に固定する。
  // 「〇〇の多い順」と出たまま場コード順に並ぶと、一番上を最多と読み違える（ファン評価 P1、2026-12-04）
  const allSmall = rows.length > 0 && rows.every((row) => row.small);
  const sortValue = allSmall ? VENUE_ORDER : (sortKey ?? top ?? VENUE_ORDER);
  const sortTechnique = sortValue === VENUE_ORDER ? null : sortValue;
  const sorted = sortLaneRows(rows, sortTechnique);
  // 並べた決まり手を積み上げの先頭（0% の側）へ。真ん中の段のままだと行ごとに始まりがずれ、並べた理由が棒で見えない。
  // 色は名前で引くので順を変えても変わらない（techniqueColor）
  const stackOrder = sortTechnique
    ? [sortTechnique, ...allTechniques.filter((tech) => tech !== sortTechnique)]
    : allTechniques;
  const chartData = sorted.map((row) => {
    const data = {
      boat_number: a("rowLabel", { venue: t(`venues.${row.venueCode}`), count: row.wins }),
      small: row.small,
      counts: {},
    };
    allTechniques.forEach((tech) => {
      data[tech] = row.shares[tech] ?? 0;
      data.counts[tech] = row.counts[tech] ?? 0;
    });
    return data;
  });

  return (
    <section className="wt-av">
      <h2>{t("analysis.wt.title")}</h2>
      <p className="wt-av-lead">{a("lead")}</p>
      <div className="wt-av-controls">
        <label htmlFor="wt-av-lane">{a("laneLabel")}</label>
        <select
          id="wt-av-lane"
          value={lane}
          onChange={(e) => {
            setLane(Number(e.target.value));
            setSortKey(null);
          }}
        >
          {LANES.map((n) => (
            <option key={n} value={n}>{t("analysis.boatN", { n })}</option>
          ))}
        </select>
        <label htmlFor="wt-av-sort">{a("sortLabel")}</label>
        <select id="wt-av-sort" value={sortValue} disabled={allSmall} onChange={(e) => setSortKey(e.target.value)}>
          {allTechniques.map((tech) => (
            <option key={tech} value={tech}>{a("sortBy", { technique: techniqueLabel(tech) })}</option>
          ))}
          <option value={VENUE_ORDER}>{a("sortVenue")}</option>
        </select>
      </div>
      {error && <InlineFetchError message={t("analysis.dataLoadError")} onRetry={retry} />}
      {!venues && !error && <p className="wt-av-loading">{t("analysis.loading")}</p>}
      {venues && (
        <>
          <p className="wt-av-base">{a("base", { n: lane, venues: rows.length, date: lastUpdated ?? "-" })}</p>
          {/* key で積み上げの順が変わるたびに作り直す。recharts は Bar の並べ替えを描き直さず、前の順が残る（ファン評価 P2） */}
          <TechniqueShareBars key={stackOrder.join("|")} chartData={chartData} allTechniques={stackOrder} techniqueLabel={techniqueLabel} t={t} />
          {rows.some((row) => row.small) && <p className="wt-av-note">{a("smallNote")}</p>}
        </>
      )}
    </section>
  );
}

export default function WinningTechniqueTab({ initialVenueCode = null }) {
  const { t } = useTranslation();
  // 切り替えは URL の ?view=all に載せる（GA4 の page_view で「全会場」を見た回数を ?tab と同じく取れ、X から直に開ける）。
  // ?tab の切り替えと同じく replace で、履歴を増やさない
  const [searchParams, setSearchParams] = useSearchParams();
  const view = searchParams.get("view") === "all" ? "all" : "venue";
  const setView = (key) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (key === "all") next.set("view", "all");
        else next.delete("view");
        return next;
      },
      { replace: true },
    );
  return (
    <>
      <div className="wt-av-switch" role="group" aria-label={t("analysis.wt.allVenues.viewLabel")}>
        {["venue", "all"].map((key) => (
          <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>
            {t(`analysis.wt.allVenues.view_${key}`)}
          </button>
        ))}
      </div>
      {view === "venue" ? <WinningTechniqueChart initialVenueCode={initialVenueCode} /> : <AllVenuesView t={t} />}
    </>
  );
}
