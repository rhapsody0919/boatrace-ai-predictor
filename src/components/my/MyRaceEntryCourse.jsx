import InlineFetchError from "../InlineFetchError";
import EntryCourseDistributionCard from "../race/EntryCourseDistributionCard";
import { useScopedStats } from "../race/RaceBeforeInfoTabFetch";
import { useMyRaceEntry } from "../../hooks/useMyRaceEntry.js";
import "../race/RaceBeforeInfoTab.css";
import "./MyRaceRaceCards.css";

// useScopedStats は最初の描画の艇で取りに行くので、6艇が決まってから描く内側に置く
function Loaded({ raceId, players }) {
  const { scopedStatsByRacer, scopedStatsFailed, retryScopedStats } = useScopedStats(raceId, players);
  return (
    <div className="my-race-card" data-testid="my-race-entry-course">
      <EntryCourseDistributionCard raceId={raceId} players={players} statsByRacer={scopedStatsByRacer}
        failed={scopedStatsFailed} onRetry={retryScopedStats} />
    </div>
  );
}

/**
 * /my のレースボード「進入の割合・前付け」（myRace.entryCourse。候補 C3）。元は直前情報タブの EntryCourseDistributionCard
 * （艇ごとに、今回と同じ枠番で出たとき本番で何コースに入ったか）。6艇の出走履歴は水面と進入・スタートの部品と同じ取り（キャッシュ共有）。
 * 失敗は元のカードの帯（InlineFetchError）。出走表が取れない失敗は部品ごと
 */
export default function MyRaceEntryCourse({ raceId }) {
  const { sortedPlayers, loading, failed } = useMyRaceEntry(raceId);
  if (failed) return <InlineFetchError onRetry={() => window.location.reload()} />;
  if (sortedPlayers.length === 0) return <div className={loading ? "my-race-card my-part-loading" : "my-race-card"} aria-busy={loading || undefined} />;
  return <Loaded key={raceId} raceId={raceId} players={sortedPlayers} />;
}
