/**
 * VenueRaceListPage の画面本体（head 要素・見出し・会場カード・一覧）。
 * 出走表の後に直近1年のコース別の節、要約2行の直下にその節へのリンクを置く（BOA-1687）。
 * コース別の節の直後に、その会場の場別攻略の記事（最大3本、ja だけ）を置く（BOA-1692）。
 * 節の帯は会場カードの頭（次のレースの直前の塊）に置く（2026-12-01）。
 * 本日の ja だけ、最下部に会場名の語を受ける短い節（2026-12-02、コアアップデートからの回復の手2、VenueLead）。
 */
import { useTranslation } from "react-i18next";
import Header from "../components/Header";
import Breadcrumb from "../components/Breadcrumb";
import VenueMeetBanner from "../components/venue/VenueMeetBanner";
import { GrandPrixVenueBanner } from "../components/meet/GrandPrixTopBanner";
import VenueGuideArticles from "../components/venue/VenueGuideArticles";
import VenueMeetMotorsSection from "../components/venue/VenueMeetMotorsSection";
import {
  PageHeader,
  RaceListBody,
  VenueCards,
  VenueCourseSection,
  VenueSummaryWithLink,
} from "./VenueRaceListPageParts";
import { venueLeadOf } from "../pure/venueLead";
import VenuePcRail from "../components/venue/VenuePcRail";
import { useMinWidth } from "../hooks/useMinWidth";
import { useRootClass } from "../hooks/useRootClass";
import { OPEN_SITE_FEEDBACK_EVENT } from "../components/siteFeedback/openEvent";
import AdSlot from "../components/AdSlot";

// SG・G1・G2 の開催中だけ、節のページ（得点率ランキング・勝ち上がり）への帯（BOA-1189）。会場カードの頭に置き、
// 次のレースの直前の塊（自動スクロールの着地点）に一緒に入れる。一覧の頭に置くと、着いたときに上へ隠れていた
// （導線の点検 2026-12-01、取りまとめの判断 B）
function MeetBannerAndCards({
  showBanner,
  venueCode,
  date,
  venueRaces,
  showCardsInGrid,
}) {
  return (
    <>
      {/* グランプリの開催中だけ、大村の会場ページから特集へ（節のページはグランプリを対象外にしているので VenueMeetBanner は出ない） */}
      {showBanner && (
        <GrandPrixVenueBanner
          venueCode={venueCode}
          races={venueRaces.map((r) => r.rawData)}
        />
      )}
      {showBanner && (
        <VenueMeetBanner
          venueCode={venueCode}
          races={venueRaces.map((r) => r.rawData)}
          today={date}
        />
      )}
      <VenueCards
        venueCode={venueCode}
        date={date}
        showCardsInGrid={showCardsInGrid}
      />
    </>
  );
}

// 最下部の「ボートレース{会場}の出走表・結果・データ」の節。最初の画面と次のレースへの自動スクロールに当てない置き場。
// 文は src/pure/venueLead.js（ボット向けと共有）
function VenueLead({ venueName, isToday, loading }) {
  const { i18n } = useTranslation();
  if (!isToday || loading || i18n.language !== "ja") return null;
  const lead = venueLeadOf(venueName);
  return (
    <section
      className="venue-lead"
      data-testid="venue-lead"
      aria-labelledby="venue-lead-title"
    >
      <h2 id="venue-lead-title">{lead.title}</h2>
      <p>{lead.text}</p>
    </section>
  );
}

// 「潮と成績」の「今日の潮」に渡す日付と締切の時刻。本日のページだけ（文言が「今日」）
const tideToday = (isToday, error, date, venueRaces) =>
  isToday && !error
    ? { date, startClocks: venueRaces.map((r) => r.startTime) }
    : null;

// 出走表の後の節（今節のモーター・コース別成績と特徴・場別攻略の記事）。画面の関数を100行の線に収めるため分けた
function SectionsAfterList({
  isToday,
  loading,
  error,
  venueCode,
  date,
  venueRaces,
}) {
  if (loading) return null;
  return (
    <>
      {/* 今節のモーター（BOA-1744）。本日だけ。節の中かは部品が race_series で決める */}
      {isToday && !error && (
        <VenueMeetMotorsSection
          venueCode={venueCode}
          today={date}
          startTimes={
            new Map(venueRaces.map((r) => [r.raceNumber, r.startTime]))
          }
        />
      )}
      {/* 途中の広告は出走表の一覧を読み終えた後の区切りに 300×250 を1つ（オーナー 2026-12-09） */}
      <AdSlot placement="venueMid" />
      {/* 直近1年のコース別成績と特徴。一覧の後に開いて出す（BOA-1687）。本日は「潮と成績」の今日の潮も */}
      <VenueCourseSection
        venueCode={venueCode}
        today={tideToday(isToday, error, date, venueRaces)}
      />
      {/* その会場の場別攻略の記事（最大3本）。1本も無い会場・ja 以外では出さない（BOA-1692） */}
      <VenueGuideArticles venueCode={venueCode} />
      {/* 広告は一覧と後ろの節の後にだけ置く。読み込み中は出さない（上の return null）（オーナー 2026-12-06「日和の型」） */}
      <AdSlot placement="venueEnd" />
    </>
  );
}

// 1440px 以上の左の面（この日の12R）を出すか。幅の印（body の venue-pc-header）は読み込み中から付ける: 読み終わってから
// 広げると、ヘッダーも本文も横へ動く（CLS、2026-12-12）。読み終わって面が無い（失敗・開催なし）ときだけ狭く戻る
function useVenuePcRail(loading, error, count) {
  const atLeast1440 = useMinWidth(1440);
  const hasRail = atLeast1440 && !loading && !error && count > 0;
  useRootClass("body", "venue-pc-header", hasRail || (atLeast1440 && loading));
  return hasRail;
}

// 1200〜1439px（pc-zero 5/5、案A）: 見出しの 1R〜12R をそのまま帯に使い（12R の帯は足さない。同じ行が2段並ぶのを避ける）、
// 要約は1行目だけ（決まり手の行は本文のコース別の節に任せる。1440px 以上の左の面と同じ。CSS）、ご意見は見出しの行の右の札にして
// 浮いたボタンを消す（要約の前後に置くと、見出し→要約→節へのリンクの隣り合いの詰め（:has）が外れる）
function VenueBandFeedback({ loading, error, count }) {
  const { t } = useTranslation();
  const atLeast1200 = useMinWidth(1200);
  const atLeast1440 = useMinWidth(1440);
  const show = atLeast1200 && !atLeast1440 && !loading && !error && count > 0;
  useRootClass("body", "venue-band-page", show);
  if (!show) return null;
  return (
    <button
      type="button"
      className="venue-band-fb"
      data-testid="venue-band-feedback"
      onClick={() => window.dispatchEvent(new Event(OPEN_SITE_FEEDBACK_EVENT))}
    >
      {t("raceSummary.pcFeedback")}
    </button>
  );
}

// PC（1440px 以上、pc-zero 3/5、2026-12-05 オーナー承認の見本）: 左にこの日の12R＋会場の要約、本文は今の並び
// （並びが決まる前・失敗・レースが無い日は面を出さない）
// （12R のカードも本文に残す）。見出しの 1R〜12R（ページの中のカードへ移る）は残す。面が無ければ今の1本の列
function VenueColumns({ rail, summary, children }) {
  // 左の面の有無で木の形を変えない。変えると、幅が 1440px をまたぐたびに本文の全部（今節のモーター等）が作り直され、
  // 取得が先頭からやり直されて「読み込み中…」に戻る（venue-motor-pair-gap-layout が CI で赤、2026-12-17）。
  // 面が無いときは同じ箱を display: contents にして、並びは今の1本の列のまま
  // 要約は見出し（.page-header）の直後の兄弟のまま置く（隣り合いの詰め :has と venue-summary.spec.js が見る）。
  // （面が無いときだけ箱の外に出す。出す・出さないで箱の位置は変わらない）
  return (
    <>
      {!rail && summary}
      <div className={rail ? "venue-pc" : "venue-pc-flat"}>
        {rail && <aside className="venue-pc__rail">{rail}</aside>}
        <div className={rail ? "venue-pc__main" : "venue-pc-flat__main"}>
          {children}
        </div>
      </div>
    </>
  );
}

export default function VenueRaceListView({
  t,
  localize,
  isToday,
  date,
  venueCode,
  venueName,
  backLink,
  loading,
  error,
  pageMeta,
  breadcrumbItems,
  venueRaces,
  cardsBeforeIndex,
  liveNextIndex,
  liveNextRace,
  nowHHMM,
  cautionNoteRef,
  gridRef,
  markerRef,
}) {
  const hasRail = useVenuePcRail(loading, error, venueRaces.length);
  const noRacesMessage = isToday
    ? t("home.noRacesToday")
    : "このレース場のデータはありません";

  const showCardsInGrid = !loading && !error && cardsBeforeIndex != null;
  const venueCards = (
    <MeetBannerAndCards
      showBanner={isToday && !loading && !error}
      {...{ venueCode, date, venueRaces, showCardsInGrid }}
    />
  );

  // 会場の常設の要約2行（直近1年、BOA-1189 GS02-b）と、出走表の後の節へのリンク（BOA-1687）。読み込みの後に出す（先に出すと見出しへ足される「節・1R〜12R」の段 約180px に押し下げられた。CLS、2026-12-09）
  const summary =
    isToday && !loading ? <VenueSummaryWithLink venueCode={venueCode} /> : null;
  const listAndAfter = (
    <>
      {/* レースの並びが決まるまで会場カードを出さない（最上部に出してから次の発走レースの直前へ移すと、カードが飛んで
          見える＝レイアウトシフト。過去の日も、読み込みの後に見出しの段が足されてカードが押し下げられた、2026-12-09） */}
      {!loading && !showCardsInGrid && venueCards}

      <RaceListBody
        loading={loading}
        error={error}
        noRacesMessage={noRacesMessage}
        backLink={backLink}
        t={t}
        cautionNoteRef={cautionNoteRef}
        venueRaces={venueRaces}
        showCardsInGrid={showCardsInGrid}
        cardsBeforeIndex={cardsBeforeIndex}
        venueCards={venueCards}
        gridRef={gridRef}
        markerRef={markerRef}
        liveNextRace={liveNextRace}
        liveNextIndex={liveNextIndex}
        venueName={venueName}
        nowHHMM={nowHHMM}
        localize={localize}
      />
      <SectionsAfterList
        {...{ isToday, loading, error, venueCode, date, venueRaces }}
      />
      <VenueLead {...{ venueName, isToday, loading }} />
    </>
  );

  return (
    <>
      <title>{pageMeta.title}</title>
      <meta name="description" content={pageMeta.description} />
      <link rel="canonical" href={pageMeta.canonical} />
      <Header />

      <div className={`venue-race-list-page${loading ? " is-loading" : ""}`}>
        <Breadcrumb items={breadcrumbItems} />

        <div className="venue-race-list-container">
          <PageHeader
            venueName={venueName}
            venueCode={venueCode}
            isToday={isToday}
            date={date}
            backLink={backLink}
            t={t}
            heading={{ loading, error, venueRaces, liveNextIndex, gridRef }}
            action={
              <VenueBandFeedback
                {...{ loading, error }}
                count={venueRaces.length}
              />
            }
          />

          <VenueColumns
            rail={
              hasRail ? (
                <VenuePcRail
                  {...{ venueRaces, liveNextIndex, isToday, localize }}
                  summary={summary}
                />
              ) : null
            }
            summary={summary}
          >
            {listAndAfter}
          </VenueColumns>
        </div>
      </div>
    </>
  );
}
