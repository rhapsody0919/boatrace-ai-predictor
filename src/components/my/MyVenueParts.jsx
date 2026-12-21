import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { VENUE_SUMMARY_STATS } from "../../data/venueSummaryStats";
import VenueTechniqueTable from "../venue/VenueTechniqueTable";
import VenueWindSection from "../venue/VenueWindSection";
import VenueMeetMotorsSection from "../venue/VenueMeetMotorsSection";
import MeetBody from "../meet/MeetBody.jsx";
import InlineFetchError from "../InlineFetchError";
import { getSeriesOfDate } from "../../services/scheduleQueries.js";
import { getMeetPage } from "../../services/meetQueries3.js";
import { venueMeetView, AFTER_PRELIM_STATES, foldHeightPx } from "../../pure/myVenueMeetView.js";
import { formatCount, venueSummaryPeriod } from "../../utils/venueSummary";
import { getTodayJST } from "../../utils/dateUtils";
import "../venue/VenueCharacteristicsCard.css";
import "./MyVenueParts.css";

/**
 * /my の今日のボードの会場の部品（主語: 会場1つ、params.venueCode。venue.courseFirstRate と同じ形）。
 * 会場ページの部品を props で使い、写しを作らない（取得・数字・訳は元と同じ）。登録（myParts.js・追加シート・訳）は次の PR。
 * - B1 決まり手の割合（全国との比）: 会場ページの VenueTechniqueTable。静的な集計で取りは無い
 * - B2 風と1コース1着率（今日の風つき）: VenueWindSection。今日の風の行は date に今日を渡して出す
 * - B4 今節のモーター上位: VenueMeetMotorsSection。節の外の日は元の1行（全機の順位へのリンク）になる
 * - B5 今節の得点率ランキングと準優ボーダー・勝負駆け: 節ページと同じ MeetBody（会場→今日の節は getSeriesOfDate、中身は getMeetPage）
 */

/** 誰の会場かの1行（複数の会場を足す人が見分ける。元の表が文の中で会場名を出していても省かない（並べたときの揃いと見分けのため）） */
function Who({ venueCode }) {
  const { t } = useTranslation();
  return (
    <p className="my-venue-parts__who" translate="no">
      {t(`venues.${venueCode}`)}
    </p>
  );
}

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
  const period = venueSummaryPeriod();
  return (
    <div className="my-venue-parts">
      <Who venueCode={params.venueCode} />
      {/* 会場ページの表の上の期間の行と同じ（直近1年の何レースか。風の部品は期間が違うので、並べて混ざらないように） */}
      <p className="my-venue-parts__period">
        {t("venueCharacteristics.periodShort", { races: formatCount(venue.races), nationalRaces: formatCount(national.races) })}
        {" ("}{period.from}〜{period.to}{")"}
      </p>
      <VenueTechniqueTable t={t} venue={venue} national={national} />
    </div>
  );
}

export function MyVenueWindPart({ params }) {
  return (
    <div className="my-venue-parts">
      <Who venueCode={params.venueCode} />
      <VenueWindSection venueCode={params.venueCode} date={getTodayJST()} />
    </div>
  );
}

// 出番の時刻（締切）は /my の部品では引かない。空の Map で時刻だけ省く
const NO_START_TIMES = new Map();

export function MyVenueMeetMotorsPart({ params }) {
  return (
    <div className="my-venue-parts">
      <Who venueCode={params.venueCode} />
      <VenueMeetMotorsSection venueCode={params.venueCode} today={getTodayJST()} startTimes={NO_START_TIMES} />
    </div>
  );
}

/** 会場→今日の節→節の中身。取りは節ページと同じ（getSeriesOfDate は今日を含む節だけ返す）。失敗は「節なし」にしない */
function useVenueMeet(venueCode, today) {
  const [state, setState] = useState({ key: null, meet: undefined, page: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  const key = `${venueCode}-${today}-${attempt}`;
  useEffect(() => {
    let alive = true;
    const fail = (error) => {
      console.error("今節の得点率の取得に失敗:", error);
      if (alive) setState({ key, meet: undefined, page: null, failed: true });
    };
    getSeriesOfDate(venueCode, today)
      .then((meet) => {
        if (alive) setState({ key, meet, page: null, failed: false });
        if (!meet) return undefined;
        return getMeetPage(venueCode, meet.start_date, today).then(
          (page) => alive && setState({ key, meet, page, failed: false }),
        );
      })
      .catch(fail);
    return () => {
      alive = false;
    };
  }, [venueCode, today, key]);
  const current = state.key === key ? state : { meet: undefined, page: null, failed: false };
  return { ...current, retry: () => setAttempt((n) => n + 1) };
}

/** 節の見出し（節名・何日目・段階）。会場名の行の下に1行で */
function MeetLine({ meet, page }) {
  const { t } = useTranslation();
  const title = (page.title ?? meet.title)?.normalize("NFKC").trim();
  const parts = [title, page.seriesDayToday != null && t("meetPage.dayN", { n: page.seriesDayToday }), t(`meetPage.stage.${page.state}`)];
  return <p className="my-venue-parts__meet">{parts.filter(Boolean).join("・")}</p>;
}

/** 順位表は50人超で縦に長い（375px で約5700px）ので、上の部分だけ見せて「全員と勝ち上がりを見る」で開く。予選後は勝ち上がりを先に出し（CSS の order）、予選最終日は準優の線まで届くよう高く開ける */
function FoldedMeetBody({ page }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <div
        className={open ? "my-venue-meet__body" : "my-venue-meet__body is-folded"}
        style={{ "--my-meet-fold": `${foldHeightPx(page.state, page.board?.semifinalSlots ?? undefined)}px` }}
      >
        <MeetBody page={page} />
      </div>
      <button type="button" className="my-venue-meet__toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {t(open ? "myBoard.venueMeet.less" : "myBoard.venueMeet.more")}
      </button>
    </>
  );
}

export function MyVenueMeetPart({ params }) {
  const { t } = useTranslation();
  const today = getTodayJST();
  const { meet, page, failed, retry } = useVenueMeet(params.venueCode, today);
  if (failed) return <InlineFetchError onRetry={retry} />;
  const view = venueMeetView(meet, page);
  if (view === "loading") return <div className="my-part-loading" aria-hidden="true" />;
  if (view === "noMeet" || view === "notOpen" || view === "outOfScope") {
    return (
      <div className="my-venue-parts">
        <Who venueCode={params.venueCode} />
        <p className="my-part-zero">{t({ noMeet: "myBoard.zero.venueMeetNone", outOfScope: "meetPage.outOfScope", notOpen: "myBoard.zero.venueMeetNotOpen" }[view])}</p>
      </div>
    );
  }
  return (
    <div className={`my-venue-parts my-venue-meet${AFTER_PRELIM_STATES.includes(page.state) ? " is-after-prelim" : ""}`}>
      <Who venueCode={params.venueCode} />
      <MeetLine meet={meet} page={page} />
      <FoldedMeetBody page={page} />
    </div>
  );
}
