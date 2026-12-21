import InlineFetchError from "../InlineFetchError";
import Course1LossCard from "../race/Course1LossCard";
import { useScopedStats } from "../race/RaceBeforeInfoTabFetch";
import { periodAnchorOf } from "../race/RaceWakuInfoTabData.jsx";
import { useMyRaceEntry } from "../../hooks/useMyRaceEntry.js";
import { recordsBeforeRace } from "../../pure/basicInfoStats.js";
import "../race/RaceWakuInfoTab.css";
import "./MyRaceRaceCards.css";

// useScopedStats は最初の描画の6艇で取りに行く（あとから艇が来ても取り直さない）ので、1号艇が決まってから描く内側に置く
function Loaded({ raceId, first }) {
  const { scopedStatsByRacer, scopedStatsFailed, retryScopedStats } = useScopedStats(raceId, [first]);
  if (scopedStatsFailed) return <InlineFetchError onRetry={retryScopedStats} />;
  return (
    <div className="my-race-card" data-testid="my-race-course1-loss">
      <Course1LossCard
        player={first}
        records={recordsBeforeRace(scopedStatsByRacer[first.racerId], raceId)}
        now={periodAnchorOf(raceId)}
        sixBoatPeriod="recent3"
        raceDate={raceId.slice(0, 10)}
      />
    </div>
  );
}

/**
 * /my のレースボード「1号艇のまくられ・差され」（myRace.course1Loss。候補 C1）。元は枠別情報タブの Course1LossCard。
 * 値はレースより前の1号艇の選手の走（getRacerScopedRaceStats。水面と進入・スタートの部品と同じキャッシュ）から作る。
 * 1号艇の選手が取れないとき（欠場・登番なし）は元のカードと同じく出さない。失敗は InlineFetchError
 */
export default function MyRaceCourse1Loss({ raceId }) {
  const { sortedPlayers, loading, failed } = useMyRaceEntry(raceId);
  if (failed) return <InlineFetchError onRetry={() => window.location.reload()} />;
  const first = sortedPlayers.find((p) => Number(p.number) === 1 && p.racerId != null) ?? null;
  if (!first) return loading ? <div className="my-race-card my-part-loading" aria-busy="true" /> : null;
  return <Loaded key={raceId} raceId={raceId} first={first} />;
}
