import InlineFetchError from "../InlineFetchError";
import VenueTendencyPanel from "../race/VenueTendencyPanel";
import { useMyRaceEntry } from "../../hooks/useMyRaceEntry.js";
import "./MyRaceRaceCards.css";

/**
 * /my のレースボード「会場×枠番の傾向」（myRace.venueTendency。候補 C5）。元はレース詳細の VenueTendencyPanel
 * （決まり手・トップスタート率・負け決まり手・展示最速転換率を6艇の枠ごとに。出走表の個人の値と別の「この枠の水面の傾向」）。
 * 主語はレースで、そのレースの会場の集計を引く。取得の失敗は元のパネルの InlineFetchError
 */
export default function MyRaceVenueTendency({ raceId }) {
  const { venueCode, loading, failed } = useMyRaceEntry(raceId);
  if (failed) return <InlineFetchError onRetry={() => window.location.reload()} />;
  if (!venueCode) return loading ? <div className="my-race-card my-part-loading" aria-busy="true" /> : null;
  return (
    <div className="my-race-card" data-testid="my-race-venue-tendency">
      <VenueTendencyPanel venueCode={venueCode} raceId={raceId} />
    </div>
  );
}
