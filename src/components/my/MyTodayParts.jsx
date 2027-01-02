import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import InlineFetchError from "../InlineFetchError";
import UpcomingDeadlineRaces from "../UpcomingDeadlineRaces";
import { useOuterAlertDay } from "../../hooks/useOuterAlertBoats";
import FormRankingDiffBars from "../analysis/FormRankingDiffBars";
import FavoriteRunsSection from "../favorites/FavoriteRunsSection";
import MyVenueTodayCards from "./MyVenueTodayCards";
import MyFavoriteVenuePicker, { MyFavoriteVenueMore } from "./MyFavoriteVenuePicker";
import MyFavoriteRacerMore from "./MyFavoriteRacerPicker";
import { RowClickContext } from "../../hooks/useRowClickTracker";
import { RaceLinkContext } from "../../hooks/useRaceLink";
import { useFavorites } from "../../hooks/useFavorites";
import VenueGrid from "../race/VenueGrid";
import VenueCourseTable from "../venue/VenueCourseTable";
import { CourseSection } from "../racer/RacerOfficialStats";
import { buildCourseRows, COURSE_SUM_PERIODS } from "../../pure/racerOfficialPeriodStats.js";
import { getRacerAllPeriodStats } from "../../services/racerQueries5.js";
import { getAllRacersLite } from "../../services/racerQueries.js";
import { getCourseWinRateBaseline } from "../../services/venueQueries.js";
import { VENUE_SUMMARY_STATS } from "../../data/venueSummaryStats";
import { venueCourseTableRows } from "../../pure/venueCourseTableRows";
import { formatCount, venueSummaryPeriod } from "../../utils/venueSummary";
import TermHintButton from "../race/TermHintButton";
import { GRADE_CONFIG } from "../../constants/gradeConfig";
import { buildFavoritesFallback, openVenueCodesOf, venuesFromTodayRaces } from "../../pure/favoriteRuns";
import { buildVenueTodayCards } from "../../pure/venueTodayCards";
import { trackEvent } from "../../utils/analytics";
import { useNowHHMM } from "../../hooks/useNowHHMM";
import { readInCautionNotes, summarizeInCautionNotes, withLiveRaces } from "../../pure/todayInCautionNotes.js";
import { liveRacesOfVenues } from "../../pure/todayLiveRaces.js";
import { getMorningDigest, getRaces, getUpcomingSeries } from "../../services/scheduleQueries";
import { computeNextOpenDates } from "../../utils/nextOpenDate";
import { getTodaysRacerFormRanking } from "../../services/racerQueries3.js";
import { getPredictions } from "../../services/predictionQueries2.js";
import { cachedAt, clearCache } from "../../services/core.js";
import { pickUpcomingDeadlineRaces } from "../../utils/raceListDisplay";
import { getTodayJST } from "../../utils/dateUtils";
import { isRaceCancelled } from "../../utils/raceCancellation";
import { HHMM_JST, raceStateLabel } from "./myRaceState.js";

/**
 * /my の今日のボードの部品の中身（入口。card id との対応は MyDashboard の PART_COMPONENTS。docs/design/my-dashboard/ plan §3・spec §2）。
 * 入口は元のページと同じ取りをして、今ある見せ方の部品に props で渡すだけ（写しを作らない）。
 * 失敗はその部品だけ InlineFetchError（ほかの部品を止めない）、0件は spec §2 の文。表に無い card は呼び手が仮の1行を出す
 */

/** 取りを1回して { status: loading|ready|failed, data, retry } を返す（呼ぶ関数は withCache が同じ鍵をまとめる） */
function useFetchOnce(load) {
  const [state, setState] = useState({ status: "loading", data: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    load().then(
      (data) => alive && setState({ status: "ready", data }),
      (error) => {
        console.error("マイボードの部品の取得に失敗:", error);
        if (alive) setState({ status: "failed", data: null });
      },
    );
    return () => {
      alive = false;
    };
  }, [attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  const retry = () => {
    setState({ status: "loading", data: null });
    setAttempt((n) => n + 1);
  };
  return { ...state, retry };
}

function Zero({ text }) {
  return <p className="my-part-zero">{text}</p>;
}

async function loadTodayRaces() {
  const result = await getRaces();
  // 失敗を「今日はレースなし」にしない（VenueGridPage の useTodayVenues と同じ判定）
  if (!result?.success || !result.data) throw new Error("今日のレースを取得できなかった");
  return result.data;
}

export function MyUpcomingDeadlinePart() {
  const { t } = useTranslation();
  const { status, data, retry } = useFetchOnce(loadTodayRaces);
  const nowHHMM = useNowHHMM(true);
  const alertDay = useOuterAlertDay(getTodayJST());
  if (status === "failed") return <InlineFetchError onRetry={retry} />;
  if (status === "ready" && pickUpcomingDeadlineRaces(data, nowHHMM).length === 0)
    return <Zero text={t("myBoard.zero.upcomingDeadline")} />;
  // 行を押すと同じ /my のレースボードを開く（race-board.md §2 の入口）
  return (
    <RaceLinkContext.Provider value={true}>
      {alertDay?.absentFailed && alertDay.byRace.size > 0 && <InlineFetchError message="欠場の情報を読み込めませんでした" />}
      <UpcomingDeadlineRaces venuesData={data ?? []} nowHHMM={nowHHMM} loading={status === "loading"} />
      {/* 行に「崩れやすい」「5号艇アラート」の札が出るので、予測を出す面の断りを置く（トップと同じ home.disclaimer、窓口 12/21） */}
      {status === "ready" && <p className="upcoming-deadline-disc" data-testid="my-upcoming-disclaimer">{t("home.disclaimer")}</p>}
    </RaceLinkContext.Provider>
  );
}

/** 注意度のメモ（形の不正は失敗として出す。/today の TodayInCaution と同じ読み方） */
const readCaution = (day) => {
  try {
    return { ic: readInCautionNotes(day.notes), failed: false };
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    console.error("本日のイン崩れ注意度の形が不正です:", error);
    return { ic: null, failed: true };
  }
};

/** 朝の一覧と、今日のレースの今の締切と中止。今日のレースの取得だけ失敗したら、朝の値のまま出す（live は null） */
async function loadCaution() {
  const [digest, live] = await Promise.all([
    getMorningDigest(getTodayJST()),
    loadTodayRaces().then((venues) => liveRacesOfVenues(venues, isRaceCancelled)).catch((error) => {
      console.error("今の締切と中止の取得に失敗（朝の値で出す）:", error);
      return null;
    }),
  ]);
  return { digest, live };
}

const CAUTION_CHIPS = 3; // 帯ごとに締切前の早い順に3レース（試作の形。全部は /today へ）

/** 帯1行: 段の名・件数・締切前の早い3レース・ほか N件 */
function CautionBand({ level, races, nowHHMM }) {
  const { t } = useTranslation();
  const open = races.filter((r) => !nowHHMM || String(r.start_time ?? "").slice(0, 5) > nowHHMM);
  return (
    <div className={`my-caution__band my-caution__band--${level}`}>
      <span className="my-caution__label">{t(`myBoard.caution.${level}`, { count: races.length })}</span>
      {open.slice(0, CAUTION_CHIPS).map((r) => (
        <Link key={r.race_id} className="my-caution__chip" to={`/my?race=${r.race_id}`} state={{ myEntry: "today_board" }} translate="no">
          {String(r.start_time ?? "").slice(0, 5)} {t(`venues.${r.venue_code}`)} {r.race_number}R
        </Link>
      ))}
      {open.length > CAUTION_CHIPS && (
        <span className="my-caution__more">{t("myBoard.caution.more", { count: open.length - CAUTION_CHIPS })}</span>
      )}
    </div>
  );
}

/** 出している締切と中止の断り（/today の欄と同じ言い方）: 今の値が取れない時は朝の時点のもの、取れた時は外した件数 */
function CautionLiveNote({ live, cancelled, retry }) {
  if (!live) return <InlineFetchError message="今の締切と中止を読み込めませんでした（締切と中止は朝の時点のもの）" onRetry={retry} />;
  return cancelled > 0 ? <p className="my-caution__note" data-testid="my-caution-cancelled">中止で外したレース {cancelled}件</p> : null;
}

/** /my は試作の短い形（帯ごとの件数と次の3レース）。全部の一覧と会場の表は /today（ファン評価 P1: 元の部品は長すぎる） */
export function MyTodayInCautionPart() {
  const { t } = useTranslation();
  const { status, data, retry } = useFetchOnce(loadCaution);
  const nowHHMM = useNowHHMM(true);
  if (status === "failed") return <InlineFetchError onRetry={retry} />;
  if (status === "loading") return <div className="my-part-loading" aria-hidden="true" />;
  const { digest, live } = data;
  const day = digest?.state === "not_generated" ? null : digest?.day;
  const { ic: morning, failed } = day ? readCaution(day) : { ic: null, failed: false };
  if (failed) return <InlineFetchError message="本日のイン崩れ注意度を読み込めませんでした" />;
  if (!morning || morning.counted === 0) return <Zero text={t("myBoard.zero.todayInCaution")} />;
  // 全部中止の日は「まだ無い」の文にせず、各帯の0件と外した件数を出す
  const ic = live ? readInCautionNotes(withLiveRaces(day, live).notes) : morning;
  const { high, low } = summarizeInCautionNotes(ic);
  const byTime = (a, b) => String(a.start_time ?? "").localeCompare(String(b.start_time ?? ""));
  const mid = ic.races.filter((r) => r.level === "mid").sort(byTime);
  return (
    <div className="my-caution">
      <CautionBand level="high" races={high} nowHHMM={nowHHMM} />
      <CautionBand level="mid" races={mid} nowHHMM={nowHHMM} />
      <CautionBand level="low" races={low} nowHHMM={nowHHMM} />
      <CautionLiveNote live={live} cancelled={ic.cancelled} retry={retry} />
      <p className="my-caution__note">{t("myBoard.caution.note")}</p>
    </div>
  );
}

const FORM_TOP = 5; // 上がった5人（spec §2。下がった選手は分析の「勝率の変化」のタブで見る）

export function MyFormRankingPart() {
  const { t } = useTranslation();
  const { status, data, retry } = useFetchOnce(() => getTodaysRacerFormRanking(FORM_TOP));
  if (status === "failed") return <InlineFetchError onRetry={retry} />;
  if (status === "loading") return <div className="my-part-loading" aria-hidden="true" />;
  if (!data?.rising?.length) return <Zero text={t("myBoard.zero.formRanking")} />;
  return (
    // 題の横の「?」（spec §2、wording-editor 2026-12-01）: 何の5人か・下がった選手の見どころ・新人の注意
    <FormRankingDiffBars title={<>{t("myBoard.formRankingRisen")}<TermHintButton termKey="myFormRanking" /></>}
      rows={data.rising} direction="up"
      venueLabel={(row) => t(`venues.${row.venue_code}`)} emptyMessage={t("myBoard.zero.formRanking")} />
  );
}

/** お気に入り選手の出走。トップの区画を題なし・☆会場の行なしで使う（☆0なら☆の付け方の案内） */
export function MyFavoriteRunsPart() {
  const { status, data, retry } = useFetchOnce(loadTodayRaces);
  const nowHHMM = useNowHHMM(true);
  if (status === "failed") return <InlineFetchError onRetry={retry} />;
  if (status === "loading") return <div className="my-part-loading" aria-hidden="true" />;
  return (
    <>
      <MyFavoriteRacerMore />
      <FavoriteRunsSection venuesData={data} nowHHMM={nowHHMM} inMyBoard
        failedView={<InlineFetchError message="お気に入り選手の出走を読み込めませんでした" />} />
    </>
  );
}

/**
 * お気に入り会場の今日（spec §2）。☆の会場ごとの会場カード（MyVenueTodayCards、案A、オーナー 2026-12-23）。
 * ☆0 は☆の付け方の文と24会場の札（MyFavoriteVenuePicker）、☆の会場がどこも今日開催していなければ0件の文。リンクは my_part_click（RowClickContext）。
 * 開催なしの会場の「次は M/D〜」はトップと同じ取り（race_series）。補助の情報なので、失敗しても行は出して日付だけ出さない
 */
const loadNextOpenDates = () => {
  const today = getTodayJST();
  return getUpcomingSeries(today).then((rows) => computeNextOpenDates(rows, today));
};

export function MyFavoriteVenuesTodayPart() {
  const { t } = useTranslation();
  const { venues: favVenueCodes } = useFavorites();
  const { status, data, retry } = useFetchOnce(loadTodayRaces);
  const nextOpen = useFetchOnce(loadNextOpenDates);
  const nowHHMM = useNowHHMM(true);
  // ☆0: 文だけにせず、その場で☆を付ける札を出す（押すと☆の会場の行に切り替わる。今日開催の会場が先、オーナー 2026-12-22）
  // 取れるまで待つ（札の並びが途中で入れ替わって別の会場を押さないように）。取れなかったときは並べ替えなしで全会場を出す
  if (favVenueCodes.length === 0)
    return (
      <>
        <Zero text={t("myBoard.favPicker.lead")} />
        {status === "loading" ? <div className="my-part-loading" aria-hidden="true" />
          : <MyFavoriteVenuePicker openCodes={status === "ready" ? openVenueCodesOf(data, isRaceCancelled) : []} />}
      </>
    );
  if (status === "failed") return <InlineFetchError onRetry={retry} />;
  if (status === "loading") return <div className="my-part-loading" aria-hidden="true" />;
  // 中止の判定はトップの「お気に入りの会場」と同じ物を渡す（全中止の会場を「終了」と取り違えない、#4279）
  const cards = buildVenueTodayCards(venuesFromTodayRaces(data), favVenueCodes, nowHHMM, { isCancelled: isRaceCancelled });
  // 全部休みの日も各会場の行（次は M/D〜）は残す。トップが出す情報を /my だけ消さない（取りまとめ 2026-12-04）
  const allClosed = cards.every((card) => card.state === "closed");
  return (
    <RowClickContext.Provider value="my.favoriteVenuesToday">
      {allClosed && <Zero text={t("myBoard.zero.favoriteVenuesToday")} />}
      <MyFavoriteVenueMore openCodes={openVenueCodesOf(data, isRaceCancelled)} />
      <MyVenueTodayCards cards={cards} nextOpenDates={nextOpen.data} />
    </RowClickContext.Provider>
  );
}

/** 今日の SG・G1。☆0の案内（FavoritesFallback）と同じ判定・同じ行の形。無い日は0件の文（spec §2、オーナー 2026-12-02） */
export function MyGradeRacesTodayPart() {
  const { t } = useTranslation();
  const { status, data, retry } = useFetchOnce(loadTodayRaces);
  const nowHHMM = useNowHHMM(true);
  if (status === "failed") return <InlineFetchError onRetry={retry} />;
  if (status === "loading") return <div className="my-part-loading" aria-hidden="true" />;
  const { gradeVenues } = buildFavoritesFallback(venuesFromTodayRaces(data), [], nowHHMM);
  if (gradeVenues.length === 0) return <Zero text={t("myBoard.zero.gradeRacesToday")} />;
  return (
    <ul className="favorite-runs__alt-list">
      {gradeVenues.map((venue) => (
        <li key={venue.venueCode} className="favorite-runs__alt">
          <span className="favorite-runs__alt-label" style={{ backgroundColor: GRADE_CONFIG[venue.grade].color }}>
            {GRADE_CONFIG[venue.grade].label}
          </span>
          <span className="favorite-runs__alt-body">
            <span className="favorite-runs__alt-venue">{t(`venues.${venue.venueCode}`)}</span>
            {venue.seriesDay != null && venue.finalStartTime && (
              <span className="favorite-runs__alt-text">
                {t("favorites.fallback.gradeLine", { day: venue.seriesDay, time: `${venue.finalStartTime}${t("home.jstNote")}` })}
              </span>
            )}
          </span>
          <Link to={`/venue/${venue.venueCode}`} className="favorite-runs__link favorite-runs__alt-link"
            onClick={() => trackEvent("my_part_click", { part_type: "my.gradeRacesToday" })}>
            {t("favorites.fallback.venuePage")}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** 今日の開催。トップの24会場の一覧をそのまま使う（縦に長いので既定の末に置く） */
export function MyVenuesTodayPart() {
  const { status, data, retry } = useFetchOnce(loadTodayRaces);
  const nowHHMM = useNowHHMM(true);
  if (status === "failed") return <InlineFetchError onRetry={retry} />;
  if (status === "loading") return <div className="my-part-loading" aria-hidden="true" />;
  return <VenueGrid venuesData={data} getVenueLink={(code) => `/venue/${code}`} nowHHMM={nowHHMM} />;
}

/**
 * 気になるレース（race.pins）。今日の予測（light）から締切・展示・1着・中止を出す。予測のキャッシュは30分なので
 * 「HH:MM 時点」と「更新」（その鍵だけ取り直す）を置く（plan §3）。時点はキャッシュに入った（取った）時刻で、
 * 部品を開いた時刻ではない（レースボードの上の札と同じ）。今日より前の raceId は保存の読みで落ちている
 */
export function MyRacePinsPart({ params }) {
  const { t } = useTranslation();
  const today = getTodayJST();
  const key = `predictions-light-${today}`;
  const { status, data, retry } = useFetchOnce(() =>
    getPredictions(today, { light: true }).then((day) => {
      // 失敗の印（fetchFailed）を「気になるレースは無い」にしない（レースボードの useRaceDay と同じ）
      if (day?.fetchFailed) throw new Error("今日の予測（気になるレース）の取得に失敗");
      return { day, at: new Date(cachedAt(key) ?? Date.now()) };
    }),
  );
  const nowHHMM = useNowHHMM(true);
  const refresh = () => {
    clearCache(key);
    retry();
  };
  if (status === "failed") return <InlineFetchError onRetry={refresh} />;
  if (status === "loading") return <div className="my-part-loading" aria-hidden="true" />;
  const byId = new Map((data?.day?.races ?? []).map((r) => [r.raceId, r]));
  const races = (params?.raceIds ?? []).map((id) => byId.get(id)).filter(Boolean)
    .sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)));
  if (races.length === 0) return <Zero text={t("myBoard.zero.racePins")} />;
  return (
    <div className="my-pins">
      <p className="my-pins__at">
        {t("myBoard.pins.at", { time: HHMM_JST.format(data.at) })}
        <button type="button" className="my-pins__refresh" onClick={refresh}>{t("myBoard.pins.refresh")}</button>
      </p>
      <ul className="my-pins__list">
        {races.map((r) => (
          <li key={r.raceId}>
            <Link className="my-pins__row" to={`/my?race=${r.raceId}`} state={{ myEntry: "today_board" }}
              onClick={() => trackEvent("my_part_click", { part_type: "race.pins" })}>
              <b translate="no">{t(`venues.${r.venueCode}`)} {r.raceNumber}R</b>
              <span>{t("myBoard.pins.deadline", { time: String(r.startTime).slice(0, 5) })}</span>
              <span className="my-pins__state">{raceStateLabel(r, nowHHMM, t)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * 会場の進入コース別1着率（☆の会場1つ）。会場ページの節と同じ静的なデータ・同じ表・同じ期間の札（取りは無い）。
 * 期間は会場ページと同じく、題の「直近1年」と「?」の頭の「集計期間: …」で示す（screens §5・number-wording.md。ファン評価 1周目）
 */
export function MyVenueCourseFirstRatePart({ params }) {
  const { t } = useTranslation();
  const national = VENUE_SUMMARY_STATS.national;
  const venue = VENUE_SUMMARY_STATS.venues[params?.venueCode];
  const rows = venueCourseTableRows(venue, national);
  if (!rows) return <Zero text={t("myBoard.zero.venueCourseFirstRate")} />;
  const period = venueSummaryPeriod();
  return (
    <>
      <div className="my-venue-course__period">
        <p className="my-part-zero">
          {t("venueCharacteristics.periodShort", { races: formatCount(venue.courseRaces), nationalRaces: formatCount(national.courseRaces) })}
        </p>
        <TermHintButton termKey="venueCourseSection" period={t("venueCharacteristics.periodRange", { from: period.from, to: period.to })} />
      </div>
      <VenueCourseTable t={t} rows={rows} />
    </>
  );
}

/**
 * 選手の進入コース別成績（公式、☆の選手1人）。選手ページの節（RacerOfficialStats の CourseSection）を、
 * 同じ取り（期別の成績・全選手の同じコースの基準）で使う。選手名は全選手の一覧（getAllRacersLite）から
 */
export function MyRacerCourseStatsPart({ params }) {
  const { t } = useTranslation();
  const racerId = params?.racerId;
  const periods = useFetchOnce(() => getRacerAllPeriodStats(racerId));
  const base = useFetchOnce(() => getCourseWinRateBaseline(getTodayJST(), null));
  const racers = useFetchOnce(getAllRacersLite);
  if (periods.status === "failed") return <InlineFetchError onRetry={periods.retry} />;
  if (periods.status === "loading") return <div className="my-part-loading" aria-hidden="true" />;
  const summary = buildCourseRows(periods.data ?? [], COURSE_SUM_PERIODS);
  const name = racers.data?.find((r) => r.racer_id === racerId)?.name?.replace(/[\s\u3000]+/g, " ");
  const courseBaseline = { status: base.status === "failed" ? "error" : base.status, national: base.data?.national ?? null, reload: base.retry };
  return (
    <>
      {/* 誰の成績かは名前が取れなくても登録番号で示す（ファン評価 T4b P2: 名前の取得の失敗で主語が消えていた） */}
      <p className="my-racer-course__who" translate="no">
        {name ? `${name}（${racerId}）` : t("myBoard.racerIdOnly", { racerId })}
      </p>
      {summary ? <CourseSection summary={summary} courseBaseline={courseBaseline} /> : <Zero text={t("myBoard.zero.racerCourseStats")} />}
    </>
  );
}
