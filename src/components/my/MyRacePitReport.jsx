import InlineFetchError from "../InlineFetchError";
import RacePitReportSection from "../race/RacePitReportSection";
import { useMyRaceEntry } from "../../hooks/useMyRaceEntry.js";
import "../race/RaceBeforeInfoTab.css";
import "./MyRaceRaceCards.css";

/**
 * /my のレースボード「ピットレポート」（myRace.pitReport。候補 C7）。元はレース詳細の直前情報タブの RacePitReportSection
 * （公式のピットレポートの選手コメントと自信度。要約・改変しない）。取得と失敗の表示は元の部品が持つ。
 * 対象外（G3・一般戦・G1/G2 の1R〜6R）は元の部品が注記の1行を出す。選んだ艇は無いので、どの艇のコメントも同じ並びで出す
 */
export default function MyRacePitReport({ raceId }) {
  const { race, sortedPlayers, loading, failed } = useMyRaceEntry(raceId);
  if (failed) return <InlineFetchError onRetry={() => window.location.reload()} />;
  if (!race) return loading ? <div className="my-race-card my-part-loading" aria-busy="true" /> : null;
  return (
    <div className="my-race-card" data-testid="my-race-pit-report">
      <RacePitReportSection raceId={raceId} raceGrade={race.raceGrade ?? null} players={sortedPlayers} focusedBoat={null} />
    </div>
  );
}
