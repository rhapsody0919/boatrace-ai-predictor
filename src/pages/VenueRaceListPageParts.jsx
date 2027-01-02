/**
 * VenueRaceListPage の表示の部品（見出し・会場カード・一覧・出走表の後のコース別の節）。
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import TermHintButton from "../components/race/TermHintButton";
import { Link } from "react-router-dom";
import FavoriteStarButton from "../components/common/FavoriteStarButton.jsx";
import LoadingScreen from "../components/LoadingScreen";
import VenueRaceBlock from "../components/venue/VenueRaceBlock";
import VenueCharacteristicsCard from "../components/venue/VenueCharacteristicsCard";
import VenueMeetHeading from "../components/venue/VenueMeetHeading";
import VenueSummaryLines from "../components/venue/VenueSummaryLines";
import { VenueMeetMotorsLink } from "../components/venue/VenueMeetMotorsSection";
import VenueDayWaterCard from "../components/venue/VenueDayWaterCard";
import { VENUE_SUMMARY_STATS } from "../data/venueSummaryStats";
import {
  VENUE_COURSE_SECTION_ID,
  venueCourseTableRows,
} from "../pure/venueCourseTableRows";
import DataFetchError from "../components/DataFetchError";
import { FETCH_FAILED_ERROR } from "../hooks/useDatePredictions";
import { formatDate } from "../utils/formatters";
import { isRaceCancelled } from "../utils/raceCancellation";
import { getDeadlineDate } from "../utils/raceDeadlineStatus";
import { useHydrated } from "../hooks/useHydrated";
import { holdScrollPosition } from "./VenueRaceListPageScroll";

// 次のレースの直上（または最上部）に置く会場カード。この日の水面傾向だけ（会場ページ用の4段、オーナー承認 2026-12-05。
// 結果タブは VenueDaySummaryCard のまま）。直近1年の「コース別成績と特徴」は畳まずに出走表の後へ移した（BOA-1687 GS02 V1。VenueCourseSection）
export function VenueCards({ venueCode, date, showCardsInGrid }) {
  return (
    <VenueDayWaterCard
      venueCode={venueCode}
      date={date}
      collapsible={showCardsInGrid}
    />
  );
}

// 出走表の後の「<会場>のコース別成績と特徴（直近1年）」の節（BOA-1687）。開いた状態で出す
// today: 本日のページだけ { date, startClocks }（「潮と成績」の「今日の潮」の1行。過去の日は null）
export function VenueCourseSection({ venueCode, today = null }) {
  return <VenueCharacteristicsCard venueCode={venueCode} today={today} />;
}

// 見出しの直下の常設の要約2行（BOA-1189）と、その直下の節へのページ内リンク（375px では節が出走表12R分
// 下になるため、BOA-1687）。数字は静的な値なので読み込みを待たずに出す。節を出さない会場ではリンクを出さない
export function VenueSummaryWithLink({ venueCode }) {
  const { t } = useTranslation();
  const hasSection = venueCourseTableRows(
    VENUE_SUMMARY_STATS.venues[venueCode],
    VENUE_SUMMARY_STATS.national,
  );
  return (
    <>
      <VenueSummaryLines venueCode={venueCode} />
      {hasSection && (
        <p className="venue-race-list__course-link">
          <a
            href={`#${VENUE_COURSE_SECTION_ID}`}
            data-testid="venue-course-section-link"
          >
            {t("venueRaceList.courseSectionLink", {
              venue: t(`venues.${venueCode}`),
            })}
          </a>
        </p>
      )}
    </>
  );
}

// 「1R〜12R」の状態。本日は次の発走より前を done（次が無ければ全部）、次を next。過去日付は状態なし（approved.md）
const jumpStateOf = (i, liveNextIndex, isToday) => {
  if (!isToday) return null;
  if (liveNextIndex < 0 || i < liveNextIndex) return "done";
  return i === liveNextIndex ? "next" : "upcoming";
};

// 見出しの下の節と日目の行と「1R〜12R」のボタン。押したらそのレースの塊へ（目印の近道と同じ移り方）
function MeetHeading({
  venueCode,
  loading,
  error,
  venueRaces,
  gridRef,
  liveNextIndex,
  isToday,
  date,
}) {
  if (loading || error || venueRaces.length === 0) return null;
  const onJump = (index) =>
    holdScrollPosition(
      () => gridRef.current?.querySelectorAll(":scope > .race-card")[index],
      gridRef.current,
    );
  const items = venueRaces.map((r, i) => ({
    id: r.id,
    raceNumber: r.raceNumber,
    startTime: r.startTime,
    state: jumpStateOf(i, liveNextIndex, isToday),
  }));
  // 今節のモーターへのページ内リンクは日付の行の横に置く（行を足すと最初のレースカードを押し下げた。
  // venue-course-table.spec の「押し下げない」。飛び先は出走表が出た本日だけ描かれるので、同じ条件で）
  const dayExtra = isToday ? <VenueMeetMotorsLink venueCode={venueCode} today={date} /> : null;
  return <VenueMeetHeading {...{ venueRaces, date, items, onJump, dayExtra }} />;
}

export function PageHeader({
  venueName,
  venueCode,
  isToday,
  date,
  backLink,
  t,
  heading,
  action = null,
}) {
  return (
    <header className="page-header">
      <div className="favorite-star-header-row">
        <h1>
          🏁 {venueName}{" "}
          {isToday
            ? t("venueRaceList.todayTitle")
            : `${t("venueRaceList.title")} (${formatDate(date)})`}
        </h1>
        <FavoriteStarButton
          type="venue"
          id={Number(venueCode)}
          name={venueName}
          entry="venue_header"
          withLabel
        />
      </div>
      {/* 1200〜1439px のご意見の札（pc-zero 5/5）。戻るのリンクの左 */}
      {action}
      <Link to={backLink} className="back-link">
        {t("venueRaceList.backToVenues")}
      </Link>
      {/* 節と日目の行と「1R〜12R」（公式の形、オーナー 2026-11-23 承認）。header の2段目に全幅で置く */}
      <MeetHeading {...heading} venueCode={venueCode} isToday={isToday} date={date} />
    </header>
  );
}

// 次のレースの目印（自動スクロールの着地点）。会場名と、いまの時刻で決めた次の締切を出し、
// そのレースのカードへの近道を置く。会場カードは縦に長いため、目印は会場カードの下＝次の
// レースのカードの直上に置き、着いた1画面目に次のレースが入るようにする（ファン評価2周目）
function NextRaceMarker({
  markerRef,
  gridRef,
  liveNextRace,
  liveNextIndex,
  venueName,
  t,
}) {
  return (
    <p
      ref={markerRef}
      className="venue-race-list__next-race-marker"
      data-testid="venue-next-race-marker"
    >
      <span>
        {liveNextRace
          ? t("venueRaceList.nextDeadlineMarker", {
              venue: venueName,
              race: liveNextRace.raceNumber,
              time: liveNextRace.startTime,
            })
          : t("venueRaceList.allClosedMarker", {
              venue: venueName,
            })}
      </span>
      {liveNextRace && (
        <button
          type="button"
          className="venue-race-list__next-race-jump"
          onClick={() =>
            holdScrollPosition(
              () =>
                gridRef.current?.querySelectorAll(":scope > .race-card")[
                  liveNextIndex
                ],
              gridRef.current,
            )
          }
        >
          {t("venueRaceList.jumpToNextRace", {
            race: liveNextRace.raceNumber,
          })}
        </button>
      )}
    </p>
  );
}

function RaceGrid({
  venueRaces,
  showCardsInGrid,
  cardsBeforeIndex,
  venueCards,
  gridRef,
  markerRef,
  liveNextRace,
  liveNextIndex,
  venueName,
  nowHHMM,
  localize,
  t,
}) {
  return (
    <div className="race-grid" ref={gridRef}>
      {venueRaces.map((race, index) => [
        showCardsInGrid && index === cardsBeforeIndex && (
          <div
            key="venue-cards"
            className="venue-race-list__next-race-cards"
            data-testid="venue-next-race-cards"
          >
            {venueCards}
            <NextRaceMarker
              markerRef={markerRef}
              gridRef={gridRef}
              liveNextRace={liveNextRace}
              liveNextIndex={liveNextIndex}
              venueName={venueName}
              t={t}
            />
            <OfficialLabelsTiming key={venueRaces[0].id} venueRaces={venueRaces} />
          </div>
        ),
        <VenueRaceBlock
          key={race.id}
          race={race}
          nowHHMM={nowHHMM}
          raceHref={localize(`/race/${race.id}`)}
        />,
      ])}
    </div>
  );
}

// 公式の札は、締切の60分前のレース情報の取得で入る。それより先のレースが残る間は、札が無くてもまだ出ていないだけ。
// 締切の時刻で決めるので、先の日の一覧でも出し、過去の日・その日の終わりでは出さない
const LABELS_LEAD_MS = 60 * 60 * 1000;
const isLabelsPending = (race, now) =>
  !isRaceCancelled(race.rawData) &&
  getDeadlineDate(race.id, race.startTime)?.getTime() - now > LABELS_LEAD_MS;

// 開いた時点で決めて固定する。読んでいる途中で消すと、下の一覧が上へ動く
export function OfficialLabelsTiming({ venueRaces }) {
  // 端末の今で決まるので、サーバーと hydrate の1回目では描かない
  return useHydrated() ? <LabelsTimingNote venueRaces={venueRaces} /> : null;
}

function LabelsTimingNote({ venueRaces }) {
  const { t } = useTranslation();
  const [show] = useState(() => venueRaces.some((race) => isLabelsPending(race, Date.now())));
  if (!show) return null;
  return (
    <p className="venue-race-list__labels-timing" data-testid="venue-labels-timing">
      {t("venueRaceList.officialLabelsTiming")}
    </p>
  );
}

// 読み込み中・取得失敗・開催なし・一覧の出し分け
export function RaceListBody({
  loading,
  error,
  noRacesMessage,
  backLink,
  cautionNoteRef,
  t,
  ...gridProps
}) {
  if (loading) {
    return (
      <LoadingScreen
        title={t("home.loadingTitle")}
        description={t("home.loadingDesc")}
      />
    );
  }
  // 取得失敗（DBタイムアウト等）を「開催なし」と誤表示しない
  if (error === FETCH_FAILED_ERROR) return <DataFetchError />;
  if (error || gridProps.venueRaces.length === 0) {
    return (
      <div className="venue-race-list-page__empty">
        <p>{noRacesMessage}</p>
        <Link to={backLink} className="back-link">
          {t("venueRaceList.backToVenues")}
        </Link>
      </div>
    );
  }
  return (
    <section className="race-list-section">
      {/* BOA-822: 札の割合が何か（全国の勝率差の帯）を一覧の上に1行。会場の「この会場の特徴」と
          並ぶので、当地の割合と読み違えない（#1602 ファン評価1周目 指摘1）。定義の細部と期間は「?」へ（V-26、plan.md §14、H5 オーナー承認 12/7）。
          この要素は GA4 の caution_visible の見える判定にも使うので消さない */}
      <p className="venue-race-list__in-caution-note" ref={cautionNoteRef}>
        {t("inCaution.listNoteShort")}
        <TermHintButton termKey="inCautionListNote" />
      </p>
      {/* 次のレースへ自動で送る間（昼）は、一覧の頭が画面の上に隠れるので、目印のすぐ下に置く（RaceGrid） */}
      {!gridProps.showCardsInGrid && (
        <OfficialLabelsTiming key={gridProps.venueRaces[0].id} venueRaces={gridProps.venueRaces} />
      )}
      <RaceGrid {...gridProps} t={t} />
    </section>
  );
}
