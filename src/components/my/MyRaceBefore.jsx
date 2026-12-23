import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import RaceBeforeInfoTabTable from "../race/RaceBeforeInfoTabTable";
import { buildBeforeInfoRows } from "../race/raceIndicators";
import { useOriginalExhibition, useEntryWeights } from "../race/RaceBeforeInfoTabFetch";
import { useRaceAnalysisData } from "../../hooks/useRaceAnalysisData";
import { useHorizontalScrollHint } from "../../hooks/useHorizontalScrollHint";
import { useMyRaceEntry } from "../../hooks/useMyRaceEntry.js";
import { hasExhibitionTime } from "../../pure/myBeforePending.js";
import MyBeforePending from "./MyBeforePending";
import "../race/RaceBeforeInfoTab.css";
import "./MyRaceBefore.css";

/**
 * /my のレースボード「展示」（myRace.before。design.md §1・§8 の5）。中身は直前情報タブの「展示情報」の表と同じ行定義
 * （buildBeforeInfoRows）から、展示・一周・まわり足・直線・チルト・部品交換・展示ST の行だけを出す。
 * 体重・調整重量・今節・展示と本番の合い方はレース詳細の直前情報タブで見る（⋯ の「レース詳細」から）。
 * 展示進入の帯は「水面と進入」（myRace.before.water）だけが持つ。取得の失敗は InlineFetchError
 */
const BEFORE_ROW_KEYS = Object.freeze(["exhibition", "oriLap", "oriTurn", "oriStraight", "tilt", "partsChanged", "exSt"]);

export default function MyRaceBefore({ raceId }) {
  const { t } = useTranslation();
  const { race, sortedPlayers, venueCode, loading, failed } = useMyRaceEntry(raceId);
  const analysis = useRaceAnalysisData(raceId, { venueCode });
  const originalExhibition = useOriginalExhibition(raceId);
  const { entryWeights } = useEntryWeights(raceId);
  const scroll = useHorizontalScrollHint([sortedPlayers.length]);
  if (failed || analysis.hasFailure) return <InlineFetchError onRetry={analysis.reload} />;
  if (sortedPlayers.length === 0) {
    return <div className={loading ? "my-before my-before--loading my-part-loading" : "my-before"} aria-busy={loading || undefined} />;
  }
  const rows = buildBeforeInfoRows({ t, players: sortedPlayers, analysis, pending: analysis.pending, originalExhibition, entryWeights })
    .filter((row) => BEFORE_ROW_KEYS.includes(row.key))
    // 並びは設計どおり（展示タイムを頭に、展示ST は最後。表の元の並びは展示ST が先）
    .sort((x, y) => BEFORE_ROW_KEYS.indexOf(x.key) - BEFORE_ROW_KEYS.indexOf(y.key));
  // 展示がまだ出ていない（展示タイムが1艇も無い）ときは、「—」だらけの表でなく「未発表」の1行。取得中は出さない
  if (!analysis.pending.motorMaintenance && !hasExhibitionTime(analysis.motorMaintenance)) {
    return <div className="my-before" data-testid="my-race-before"><MyBeforePending nameKey="exhibition" raceId={raceId} startTime={race?.startTime} /></div>;
  }
  return (
    <div className="my-before" data-testid="my-race-before">
      <RaceBeforeInfoTabTable sortedPlayers={sortedPlayers} rows={rows} detailScroll={scroll} scrollRef={scroll.ref}
        deepLink={(tab) => `/winning-technique?race_id=${raceId}&tab=${tab}`} onLinkClick={() => () => {}} />
    </div>
  );
}
