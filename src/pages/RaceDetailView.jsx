/**
 * RaceDetailPage の見た目の部品（URL が違う・見出し・本体・空の知らせ。RaceDetailPage.jsx から字のまま移した。越えの単位を割るため）
 */

import { Link } from "react-router-dom";

import Header from "../components/Header";
import AssistViewSwitch from "../components/race/assist/AssistViewSwitch";
import TermHintButton from "../components/race/TermHintButton.jsx";

import Breadcrumb from "../components/Breadcrumb";
import LoadingScreen from "../components/LoadingScreen";
import {
  PredictionSection,
  RaceBottomNav,
  RaceNavCard,
  RaceNumberStrip,
  RaceEntrantsSummary,
} from "../components/race";
import DataFetchError from "../components/DataFetchError";
import { FETCH_FAILED_ERROR, NO_DATA_ERROR } from "../hooks/useDatePredictions";

import { RACE_STATUS } from "../utils/raceStatus";
import { isRaceCancelled } from "../utils/raceCancellation";
import { getTodayJST } from "../utils/dateUtils";
import { formatDateLocalized } from "../utils/formatters";
import { useRootClass } from "../hooks/useRootClass";
import { useMinWidth } from "../hooks/useMinWidth";
import RacePcNow from "../components/race/RacePcNow";
import AdSlot from "../components/AdSlot";

// ヘッダーの左右を本文の列にそろえる（Header.css の body.race-wide-header）
const WIDE_HEADER = "race-wide-header";

export function InvalidUrlView({ t, localize }) {
  useRootClass("body", WIDE_HEADER);
  return (
    <>
      <title>{t("meta.title")}</title>
      <Header />
      <div className="race-detail-page-v2">
        <div className="race-detail-page-v2__container">
          <div className="race-detail-page-v2__empty">
            <p>{t("raceDetailPage.invalidUrl")}</p>
            <Link to={localize("/")} className="back-link">
              {t("raceDetailPage.backToHome")}
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}

function RaceKicker({ gradeConfig, seriesTitle }) {
  return gradeConfig || seriesTitle ? (
    <p className="race-detail-kicker">
      {gradeConfig && (
        // 札と「グレードとは」の「?」を1つの塊にし、「?」が節タイトルの説明に見えないようにする
        // （「?」の無かった7語、オーナー 2026-12-03。ファン評価 P2）
        <span className="race-detail-grade-group">
          <span
            className="race-detail-grade"
            style={{ backgroundColor: gradeConfig.color }}
            translate="no"
          >
            {gradeConfig.label}
          </span>
          <TermHintButton termKey="raceGrade" />
        </span>
      )}
      {seriesTitle && (
        <span
          className="race-detail-kicker__title"
          title={seriesTitle}
          translate="no"
        >
          {seriesTitle}
        </span>
      )}
    </p>
  ) : null;
}

function StageChipView({ stageChip }) {
  return stageChip ? (
    <>
      {" "}
      <span
        className={`race-detail-stage race-detail-stage--${stageChip.variant}`}
        title={stageChip.title}
        translate={stageChip.isOfficial ? "no" : undefined}
      >
        {stageChip.emoji && <span aria-hidden="true">{stageChip.emoji} </span>}
        {stageChip.label}
      </span>
    </>
  ) : null;
}

function RaceDetailHeader({
  t,
  i18n,
  venueName,
  parsed,
  stageChip,
  seriesDayLabel,
  isToday,
  status,
  racePrediction,
  date,
  raceListLink,
}) {
  return (
    <header className="page-header">
      <h1>
        🚤 {venueName} {parsed.raceNo}R
        <StageChipView stageChip={stageChip} />
        {seriesDayLabel && (
          <>
            {" "}
            <span className="race-detail-series-day">{seriesDayLabel}</span>
          </>
        )}
        {!isToday && ` (${formatDateLocalized(date, i18n.resolvedLanguage)})`}
        {/* 締切前は締切時刻を見出しにも出す。タブの上に帯と要約を置いたので、下の
            「データ分析結果（締切 …）」が375pxの最初の画面から外れた（BOA-1189 ファン評価2周目 指摘2）。
            本日でないレースも出す: 768px 以下は下の見出しを隠したので、ここが唯一の締切の表示（#4654 の後） */}
        {status === RACE_STATUS.UPCOMING &&
          // 本日でない日は status が時刻で決まらず、結果の無い過去のレースも UPCOMING になる。本日か先の日だけに出す
          (isToday || date > getTodayJST()) &&
          !isRaceCancelled(racePrediction) &&
          racePrediction?.startTime && (
            <>
              {" "}
              <span
                className="race-detail-deadline"
                data-testid="race-detail-deadline"
              >
                {t("section.resultTitleDeadline", {
                  time: racePrediction.startTime,
                })}
              </span>
            </>
          )}
      </h1>
      <Link to={raceListLink} className="back-link">
        {t("raceDetailPage.backToList")}
      </Link>
    </header>
  );
}

function EmptyNotice({ message, raceListLink, t }) {
  return (
    <div className="race-detail-page-v2__empty">
      <p>{message}</p>
      <Link to={raceListLink} className="back-link">
        {t("raceDetailPage.backToList")}
      </Link>
    </div>
  );
}

function RaceDetailLoaded({
  t,
  raceId,
  parsed,
  date,
  isToday,
  status,
  racePrediction,
  prediction,
  selectedRace,
  venueRaces,
  venues,
  isAnalyzing,
  loading,
  onNavigate,
  onVenueChange,
}) {
  const isPc = useMinWidth(1440);
  // 1800px 以上はレースだけ右に「レースの今」の面（pc-zero 2/5）
  const hasSide = useMinWidth(1800);
  useRootClass("body", "race-pc-header", isPc);
  const showEntrants = !prediction?.error && !isRaceCancelled(prediction);
  const main = (
    <RaceDetailMain
      {...{ t, raceId, parsed, date, isToday, status, prediction, selectedRace }}
      {...{ venueRaces, venues, isAnalyzing, loading, onNavigate, onVenueChange }}
    />
  );
  return (
    <>
      {/* 1R〜12R の帯と出走6艇の1〜2行（BOA-1189 GS01-c、2026-10-31 オーナー決定、11-01 A案で要約を縮めた）。タブの上に置く */}
      <RaceNumberStrip
        races={venueRaces}
        currentRaceId={raceId}
        venueCode={parsed.venueCode}
        date={date}
        raceGrade={racePrediction.raceGrade ?? null}
        raceTitle={racePrediction.raceTitle ?? null}
      />
      {isPc ? (
        // PC（1440px 以上）の配置（pc-zero、2026-12-05 オーナー承認）。左に6艇の面（貼り付く）＋本文。
        // 1439px 以下（スマホを含む）は下の元の並び。1200〜1439px の帯は、イン屋の札と前付けの事実が
        // 1艇 約160px に入らないので見送った（e2e/race-entrants-inya-facts.spec.js の札と事実の間 8px）
        <div className={`race-pc${showEntrants ? (hasSide ? " race-pc--side" : "") : " race-pc--no-rail"}`}>
          {showEntrants && (
            <aside className="race-pc__rail">
              <RaceEntrantsSummary
                players={prediction?.allPlayers}
                raceId={raceId}
                variant="rail"
              />
            </aside>
          )}
          <div className="race-pc__main">{main}</div>
          {showEntrants && hasSide && (
            <aside className="race-pc__side">
              <RacePcNow prediction={prediction} racePrediction={racePrediction} />
              {/* 右の列の広告は面の下に1つ。右の列がある幅（1800px 以上）でだけ描き、狭い幅で CSS で隠した枠を残さない */}
              <AdSlot placement="raceSide" />
            </aside>
          )}
        </div>
      ) : (
        <>
          {/* 中止のレースは出走6艇を出さない。中止の知らせを最初の画面に残す（ファン評価1周目 指摘1） */}
          {showEntrants && (
            <RaceEntrantsSummary players={prediction?.allPlayers} raceId={raceId} />
          )}
          {main}
        </>
      )}
    </>
  );
}

// タブと下の案内（PC とスマホで同じ）
function RaceDetailMain({
  t,
  raceId,
  parsed,
  date,
  isToday,
  status,
  prediction,
  selectedRace,
  venueRaces,
  venues,
  isAnalyzing,
  loading,
  onNavigate,
  onVenueChange,
}) {
  return (
    <>
      <PredictionSection
        prediction={prediction}
        selectedRace={selectedRace}
        isAnalyzing={isAnalyzing || loading}
        date={isToday ? undefined : date}
        status={status}
      />

      {isToday && (
        <div className="analysis-tools-link-section">
          <Link
            to={`/winning-technique?venue_code=${parsed.venueCode}&race_id=${raceId}&tab=motor`}
            className="analysis-tools-link"
          >
            📊 {t("panel.analysisToolsLink")}
          </Link>
        </div>
      )}

      {/* 細いバナーはタブの中身を読み終えた後、移動の節の前（タブの上には置かない。オーナー 2026-12-07）。
          出走前は出走表の後の 300×250（PredictionPanelAnalysisTools の raceMidRect）に代え、結果の出たレースだけに出す（オーナー 2026-12-09） */}
      {prediction?.result?.finished && <AdSlot placement="raceMid" />}

      <RaceNavCard
        races={venueRaces}
        selectedRace={selectedRace}
        onNavigate={onNavigate}
        venues={venues}
        selectedVenueId={parsed.venueCode}
        onVenueChange={onVenueChange}
      />

      {/* 広告は移動の節の後、ページの一番下にだけ置く（操作の途中に入れない。オーナー 2026-12-06「日和の型」） */}
      <AdSlot placement="raceEnd" />
    </>
  );
}

function RaceDetailBody({
  loading,
  error,
  racePrediction,
  raceListLink,
  t,
  ...rest
}) {
  if (loading) {
    return (
      <LoadingScreen
        title={t("home.loadingTitle")}
        description={t("home.loadingDesc")}
      />
    );
  }
  if (error === FETCH_FAILED_ERROR) return <DataFetchError />;
  if (error === NO_DATA_ERROR) {
    return (
      <EmptyNotice
        message={t("raceDetailPage.noDataForDate")}
        raceListLink={raceListLink}
        t={t}
      />
    );
  }
  if (error || !racePrediction) {
    return (
      <EmptyNotice
        message={t("raceDetailPage.notFound")}
        raceListLink={raceListLink}
        t={t}
      />
    );
  }
  return (
    <RaceDetailLoaded
      t={t}
      loading={loading}
      racePrediction={racePrediction}
      {...rest}
    />
  );
}

export function RaceDetailView({
  showViewSwitch,
  raceId,
  pageMeta,
  breadcrumbItems,
  heading,
  t,
  i18n,
  venueName,
  parsed,
  isToday,
  status,
  racePrediction,
  date,
  raceListLink,
  loading,
  error,
  prediction,
  selectedRace,
  venueRaces,
  venues,
  isAnalyzing,
  navigateToRace,
  navigateToVenue,
}) {
  const { gradeConfig, seriesTitle, stageChip, seriesDayLabel } = heading;
  useRootClass("body", WIDE_HEADER);
  return (
    <>
      {/* 開催日を入れる。無いと同じ会場・同じR番号の全日付で title・description が同じになり、
          検索結果で重複扱いになる（集客レーン、2026-10-02） */}
      <title>{pageMeta.title}</title>
      <meta name="description" content={pageMeta.description} />
      {/* 4言語で出すページなので、canonical は表示中の言語の URL（hreflang と合わせる） */}
      <link rel="canonical" href={pageMeta.canonical} />
      <Header />
      {/* 上部の切り替え（BOA-430 PR6、D-22）。サイトのヘッダーの直下、パンくずの上（承認モック pr6-switch） */}
      {showViewSwitch && <AssistViewSwitch current="race" raceId={raceId} />}

      <div className="race-detail-page-v2">
        <Breadcrumb items={breadcrumbItems} />

        <div className="race-detail-page-v2__container">
          {/* 節の名の行と見出しは、読み込みの後に中身と一緒に出す。先に出すと、着いた後に節の名の行（約22px）が見出しの上に入り、
              見出しと下がずれた（GSC のモバイルの CLS 不良、手元の試験で 0.042）。LCP の要素は中身の h2 なので遅れない */}
          {!loading && <RaceKicker gradeConfig={gradeConfig} seriesTitle={seriesTitle} />}
          {!loading && <RaceDetailHeader
            t={t}
            i18n={i18n}
            venueName={venueName}
            parsed={parsed}
            stageChip={stageChip}
            seriesDayLabel={seriesDayLabel}
            isToday={isToday}
            status={status}
            racePrediction={racePrediction}
            date={date}
            raceListLink={raceListLink}
          />}

          <RaceDetailBody
            loading={loading}
            error={error}
            racePrediction={racePrediction}
            raceListLink={raceListLink}
            t={t}
            raceId={raceId}
            parsed={parsed}
            date={date}
            isToday={isToday}
            status={status}
            prediction={prediction}
            selectedRace={selectedRace}
            venueRaces={venueRaces}
            venues={venues}
            isAnalyzing={isAnalyzing}
            onNavigate={navigateToRace}
            onVenueChange={navigateToVenue}
          />
        </div>
      </div>

      {selectedRace && (
        <RaceBottomNav
          races={venueRaces}
          selectedRace={selectedRace}
          onNavigate={navigateToRace}
          venues={venues}
          selectedVenueId={parsed.venueCode}
          onVenueChange={navigateToVenue}
        />
      )}
    </>
  );
}
