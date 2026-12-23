import { useTranslation } from "react-i18next";
import DataRaceTable from "../race/DataRaceTable";
import InlineFetchError from "../InlineFetchError";
import RaceStartFormation from "../race/RaceStartFormation";
import { exhibitionStartTimings, startFormationRows } from "../race/startFormation";
import { useScopedStats } from "../race/RaceBeforeInfoTabFetch";
import { useRaceAnalysisData } from "../../hooks/useRaceAnalysisData";
import { useMyRaceEntry } from "../../hooks/useMyRaceEntry.js";
import { recordsBeforeRace, SMALL_SAMPLE_THRESHOLD } from "../../pure/basicInfoStats.js";
import { todayCourseOf } from "../../pure/exhibitionCourse.js";
import { computeStConsideration } from "../../utils/stConsideration";
import MyBeforePending from "./MyBeforePending";
import "../race/RaceBeforeInfoTab.css";
import "./MyRaceBefore.css";

/** 平均ST（公式）・平均ST（直近30走）。F・L の本数は表の艇名の横の札（データ出走表と同じ） */
const START_ROW_KEYS = Object.freeze(["avgSt", "avgSt30"]);

/**
 * 出遅率の行（ST考察カードと同じ computeStConsideration。表示のレースより前の走だけ、展示進入のコースで数える。
 * 展示の前は枠なりを想定。同じコース・級別の平均との差は /races の枠別情報で見る）。走数が少ない値は薄く
 */
function lateRateRow(t, players, scopedByRacer, raceId, maintenance) {
  const statsOf = (p) => {
    const records = p.racerId ? scopedByRacer[p.racerId] : undefined;
    if (!Array.isArray(records)) return records === null ? null : undefined;
    return computeStConsideration(recordsBeforeRace(records, raceId), { course: todayCourseOf(maintenance, p.number).course });
  };
  return {
    key: "lateRate", label: t("stConsideration.late"), shortLabel: t("stConsideration.late"), hintKey: "stLate", tab: null, best: null,
    render: (p) => {
      const s = statsOf(p);
      if (s === undefined) return <span className="drt-skeleton" aria-hidden="true" />;
      if (s === null || s.lateRate === null) return "—";
      return <span className={`drt-value${s.n < SMALL_SAMPLE_THRESHOLD ? " is-small-sample" : ""}`}>{s.lateRate.toFixed(1)}%</span>;
    },
  };
}

/**
 * /my のレースボード「スタート」（myRace.before.start。design.md §1・§8 の5）。展示のスタート隊形（展示進入の順。RaceStartFormation）と、
 * 平均ST（公式）・平均ST（直近30走）・F本数（艇名の横）・出遅率の表。表を先に、隊形をその下に置く（狭いと隊形の字が潰れるため）
 */
export default function MyRaceBeforeStart({ raceId }) {
  const { t } = useTranslation();
  const { race, sortedPlayers, venueCode, loading, failed } = useMyRaceEntry(raceId);
  const analysis = useRaceAnalysisData(raceId, { venueCode });
  const { scopedStatsByRacer, scopedStatsFailed, retryScopedStats } = useScopedStats(raceId, sortedPlayers);
  if (failed || analysis.hasFailure) return <InlineFetchError onRetry={analysis.reload} />;
  if (!race) return <div className={loading ? "my-before my-before--loading my-part-loading" : "my-before"} aria-busy={loading || undefined} />;
  const formation = startFormationRows(exhibitionStartTimings(analysis.motorMaintenance, analysis.stPredictability, sortedPlayers.map((p) => p.number)));
  const lateRow = lateRateRow(t, sortedPlayers, scopedStatsByRacer, raceId, analysis.motorMaintenance);
  return (
    <div className="my-before my-before--start" data-testid="my-race-before-start">
      {scopedStatsFailed && <InlineFetchError onRetry={retryScopedStats} />}
      <DataRaceTable mine raceId={raceId} venueCode={venueCode} prediction={{ allPlayers: sortedPlayers }}
        rowsFor={(rows) => [...rows.filter((row) => START_ROW_KEYS.includes(row.key)), lateRow]} />
      {/* スタート展示の並びがまだそろっていない（展示ST・進入が出ていない）ときは「未発表」の1行。取得中は出さない */}
      {!formation && !analysis.pending.motorMaintenance && !analysis.pending.stPredictability && <MyBeforePending nameKey="start" raceId={raceId} startTime={race.startTime} />}
      {formation && (
        <section className="rbi-card rbi-start-formation">
          <RaceStartFormation rows={formation.map((r) => ({ ...r, fastest: false }))}
            titleKey="beforeInfo.startFormationTitle" captionKey="beforeInfo.startFormationCaption" />
        </section>
      )}
    </div>
  );
}
