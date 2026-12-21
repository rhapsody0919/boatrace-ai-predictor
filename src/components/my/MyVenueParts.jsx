import { useTranslation } from "react-i18next";
import { VENUE_SUMMARY_STATS } from "../../data/venueSummaryStats";
import VenueTechniqueTable from "../venue/VenueTechniqueTable";
import VenueWindSection from "../venue/VenueWindSection";
import VenueMeetMotorsSection from "../venue/VenueMeetMotorsSection";
import { getTodayJST } from "../../utils/dateUtils";
import "../venue/VenueCharacteristicsCard.css";
import "./MyVenueParts.css";

/**
 * /my の今日のボードの会場の部品（主語: 会場1つ、params.venueCode。venue.courseFirstRate と同じ形）。
 * 会場ページの部品を props で使い、写しを作らない（取得・数字・訳は元と同じ）。登録（myParts.js・追加シート・訳）は次の PR。
 * - B1 決まり手の割合（全国との比）: 会場ページの VenueTechniqueTable。静的な集計で取りは無い
 * - B2 風と1コース1着率（今日の風つき）: VenueWindSection。今日の風の行は date に今日を渡して出す
 * - B4 今節のモーター上位: VenueMeetMotorsSection。節の外の日は元の1行（全機の順位へのリンク）になる
 */

/** 会場の集計が無い（コードが範囲外など）ときの空 */
function Zero() {
  const { t } = useTranslation();
  return <p className="my-part-zero">{t("myBoard.zero.venueCourseFirstRate")}</p>;
}

export function MyVenueTechniquePart({ params }) {
  const { t } = useTranslation();
  const venue = VENUE_SUMMARY_STATS.venues[params?.venueCode];
  const national = VENUE_SUMMARY_STATS.national;
  if (!venue?.techniques) return <Zero />;
  return (
    <div className="my-venue-parts">
      <VenueTechniqueTable t={t} venue={venue} national={national} />
    </div>
  );
}

export function MyVenueWindPart({ params }) {
  return (
    <div className="my-venue-parts">
      <VenueWindSection venueCode={params.venueCode} date={getTodayJST()} />
    </div>
  );
}

// 出番の時刻（締切）は /my の部品では引かない。空の Map で時刻だけ省く
const NO_START_TIMES = new Map();

export function MyVenueMeetMotorsPart({ params }) {
  return (
    <div className="my-venue-parts">
      <VenueMeetMotorsSection venueCode={params.venueCode} today={getTodayJST()} startTimes={NO_START_TIMES} />
    </div>
  );
}
