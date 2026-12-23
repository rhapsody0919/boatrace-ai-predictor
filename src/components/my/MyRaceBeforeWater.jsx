import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import RaceBeforeInfoTabTable from "../race/RaceBeforeInfoTabTable";
import RaceBeforeInfoTabWeather from "../race/RaceBeforeInfoTabWeather";
import { buildExhibitionCourseRow } from "../race/raceIndicators";
import { useRaceAnalysisData } from "../../hooks/useRaceAnalysisData";
import { useHorizontalScrollHint } from "../../hooks/useHorizontalScrollHint";
import { useMyRaceEntry } from "../../hooks/useMyRaceEntry.js";
import { hasExhibitionCourse } from "../../pure/myBeforePending.js";
import MyBeforePending from "./MyBeforePending";
import "../race/RaceBeforeInfoTab.css";
import "./MyRaceBefore.css";

/**
 * /my のレースボード「水面と進入」（myRace.before.water。design.md §1・§8 の5）。天候・気温水温・風・波（直前情報タブの気象カード）と、
 * 展示進入の帯（表の「展示進入」の行。前付けは行の中の一言）。展示進入の帯はこの部品だけが持つ（展示・スタートの部品は持たない）。
 * 気象はレースの行（useDatePredictions の weather）から。取得の失敗は InlineFetchError
 */
export default function MyRaceBeforeWater({ raceId }) {
  const { t } = useTranslation();
  const { race, sortedPlayers, venueCode, loading, failed } = useMyRaceEntry(raceId);
  const analysis = useRaceAnalysisData(raceId, { venueCode });
  const scroll = useHorizontalScrollHint([sortedPlayers.length]);
  if (failed || analysis.hasFailure) return <InlineFetchError onRetry={analysis.reload} />;
  if (!race) return <div className={loading ? "my-before my-before--loading my-part-loading" : "my-before"} aria-busy={loading || undefined} />;
  // 狭い部品では「1コース」を6列に並べると13px未満に追い込まれるので、セルは数字だけにして行名へ「（コース）」を移す
  const base = buildExhibitionCourseRow({ t, raceId, motorMaintenance: analysis.motorMaintenance, pending: analysis.pending, numberOnly: true });
  const row = base && { ...base, label: t("myBoard.exhibitionCourseRow"), shortLabel: t("myBoard.exhibitionCourseRow") };
  return (
    <div className="my-before my-before--water" data-testid="my-race-before-water">
      <RaceBeforeInfoTabWeather weather={race.weather} venueCode={venueCode} whenEmpty={<MyBeforePending nameKey="weather" raceId={raceId} startTime={race.startTime} />} />
      {/* 展示進入がまだ無い（行が無い・値が1艇も無い）ときは、空白にせず「未発表」の1行。取得中は出さない */}
      {row && (analysis.pending.motorMaintenance || hasExhibitionCourse(analysis.motorMaintenance)) ? (
        <RaceBeforeInfoTabTable sortedPlayers={sortedPlayers} rows={[row]} detailScroll={scroll} scrollRef={scroll.ref}
          deepLink={() => ""} onLinkClick={() => () => {}} />
      ) : !analysis.pending.motorMaintenance && <MyBeforePending nameKey="course" raceId={raceId} startTime={race.startTime} />}
    </div>
  );
}
