import {
  RacerProfileHeader,
  RacerProfileCard,
  RacerMotorStatusCard,
  RacerPerformanceStats,
  RacerNewsList,
  RacerOfficialStats,
} from "../components/racer";
import { RacerPageToc } from "../components/racer/RacerPageToc";
import RacerOfficialStatsLoading from "../components/racer/RacerOfficialStatsLoading";
import RacerFrontTaking from "../components/racer/RacerFrontTaking";
import RacerRankSection from "../components/racer/RacerRankSection";
import RacerSummaryBlock from "../components/racer/RacerSummaryBlock";
import RacerTodayRuns from "../components/racer/RacerTodayRuns";
import RacerMeetStanding from "../components/racer/RacerMeetStanding";
import { Link } from "react-router-dom";
import DataFetchError from "../components/DataFetchError";
import InlineFetchError from "../components/InlineFetchError";
import { useTranslation } from "react-i18next";
import { useMinWidth } from "../hooks/useMinWidth";
import { filterFreshNews, todayJstKey } from "../pure/racerNewsDate.js";
import { useRootClass } from "../hooks/useRootClass";
import { OPEN_SITE_FEEDBACK_EVENT } from "../components/siteFeedback/openEvent";

function PeriodSection({ periodFailed, periodRows, onRetry, racerName, courseBaseline }) {
  if (periodFailed) return <InlineFetchError message="公式成績（期別・進入コース別）を読み込めませんでした。" onRetry={onRetry} />;
  // 期別の行が届く前は、読み終わりと同じ見出しと表の頭の枠で場所を取る（届いた時に下の節が跳ねない）
  if (!periodRows) return <RacerOfficialStatsLoading racerName={racerName} />;
  return <RacerOfficialStats rows={periodRows} racerName={racerName} courseBaseline={courseBaseline} />;
}

// 要約に公式の級が出ているときだけ、そちらは見られると添える（新人・長期休みは級が無い）
const latestFailedMessage = (hasOfficialGrade) =>
  `直近の出走表の級と勝率を読み込めませんでした。${hasOfficialGrade ? "上の公式の級と成績はそのまま見られます。" : ""}`;

// プロフィールからニュースまでの節（PC とスマホで同じ並び）
function RacerSections({
  racerId,
  data,
  displayName,
  front,
  period,
  motorStatus,
  stats,
  statsLoading,
  todayVenueCode,
  onHistoryStateChange,
  onRetryData,
}) {
  // 掲載から90日を過ぎた記事は出さない（オーナー承認 2026-12-16）。残りが0件なら節ごと出さない
  const freshNews = filterFreshNews(data.news, todayJstKey());
  return (
    <>
      <div id="racer-profile">
        <RacerProfileCard profile={data.profile} racerId={racerId} />
        {data.profile && (
          <RacerFrontTaking
            summary={front.frontTaking}
            failed={front.frontTakingFailed}
            onRetry={front.retryFrontTaking}
          />
        )}
      </div>
      {/* 今日走る選手だけ、今節の全員の得点率の中の位置（2026-11-30 オーナー承認のモック）。取得が遅れて届くので、
          上の帯・プロフィールの2列より下に置き、届いたときに上の並びを押し下げない（#3831 の E2E） */}
      {data.profile && <RacerMeetStanding racerId={racerId} latestRaceDate={data.latestRaceDate} />}
      <div id="racer-official">
        <PeriodSection
          periodFailed={period.periodFailed}
          periodRows={period.periodRows}
          onRetry={period.retryPeriod}
          racerName={data.profile ? displayName : null}
          courseBaseline={period.courseBaseline}
        />
      </div>
      {/* 全選手の中の順位（案A、承認 2026-12-16）。今期の行が無い選手・足切りに届かない選手は節ごと出ない */}
      {data.profile && (
        <div id="racer-rank">
          <RacerRankSection key={racerId} racerId={racerId} racerName={displayName} />
        </div>
      )}
      <div id="racer-motor">
        <RacerMotorStatusCard status={motorStatus} />
      </div>
      <RacerPerformanceStats
        racerId={racerId}
        racerName={data.profile ? displayName : null}
        stats={stats}
        loading={statsLoading}
        todayVenueCode={todayVenueCode}
        onHistoryStateChange={onHistoryStateChange}
        periodRows={period.periodRows}
        grade={data.grade}
      />
      {/* ニュースが0件（90日を過ぎた記事を除いた残りも含む）の選手（プロフィールがある）には節ごと出さない。プロフィールが無い選手のページは
          全体が空の状態なので、空の案内を残す（e2e/smoke/racers.spec.js が固定） */}
      {data.newsFailed ? (
        <div id="racer-news">
          <div className="racer-news-list">
            <h2>ニュース</h2>
            <InlineFetchError message="ニュースを読み込めませんでした。" onRetry={onRetryData} />
          </div>
        </div>
      ) : (
        (!data.profile || freshNews.length > 0) && (
          <div id="racer-news">
            <RacerNewsList news={freshNews} />
          </div>
        )
      )}
    </>
  );
}

// PC（1440px 以上）の左の面: 今日の出走・目次（縦の一覧）・ご意見の入口。浮いたご意見のボタンは body の pc-rail-page で消す
function RacerPcRail({ todayRuns, toc }) {
  const { t } = useTranslation();
  useRootClass("body", "pc-rail-page");
  useRootClass("body", "racer-pc-header");
  return (
    <>
      {todayRuns}
      {toc}
      <button
        type="button"
        className="racer-pc__feedback"
        onClick={() => window.dispatchEvent(new Event(OPEN_SITE_FEEDBACK_EVENT))}
      >
        {t("raceSummary.pcFeedback")}
      </button>
    </>
  );
}

// 取得が終わって失敗しなかったときの本体（元の RacerProfile の `!loading && !error` の中身）
export default function RacerProfileLoaded({
  racerId,
  data,
  displayName,
  front,
  period,
  summary,
  motorStatus,
  stats,
  statsLoading,
  todayVenueCode,
  onHistoryStateChange,
  onRetryData,
}) {
  // PC（1440px 以上、pc-zero 4/5、2026-12-05 オーナー承認の見本）: 見出しを1行に、左に今日の出走（貼り付く）、本文に成績
  const wide = useMinWidth(1440) && Boolean(data.profile);
  const todayRuns = data.profile && <RacerTodayRuns racerId={racerId} periodRows={period.periodRows} />;
  const summaryBlock = data.profile && !period.periodFailed && (
    <RacerSummaryBlock
      racerId={racerId}
      name={displayName}
      grade={data.grade}
      latestRaceDate={data.latestRaceDate}
      periodRows={period.periodRows}
      // 期別の行が届く前は undefined（取得中）、届いて出走が無ければ null
      summary={period.periodRows ? summary : undefined}
      front={front.frontTaking}
    />
  );
  const body = <RacerSections {...{ racerId, data, displayName, front, period, motorStatus, stats }} {...{ statsLoading, todayVenueCode, onHistoryStateChange, onRetryData }} />;
  return (
    <>
      <RacerProfileHeader
        profile={data.profile}
        grade={data.grade}
        racerId={racerId}
        isInya={front.frontTaking?.isInya === true}
        inyaFacts={front.frontTaking}
        wide={wide}
      />
      {/* 幅が変わっても下の節（絞り込みの状態を持つ）を作り直さないよう、本文の包みと目次・節の位置は PC とスマホで同じにする */}
      <div className={wide ? "racer-pc" : undefined}>
        {wide && (
          <aside className="racer-pc__rail">
            <RacerPcRail todayRuns={todayRuns} toc={<RacerPageToc rail />} />
          </aside>
        )}
        <div className="racer-pc__main">
          {wide ? (
            summaryBlock
          ) : (
            // PC（1200〜1439px）で今日の出走｜成績の要約の2列にする包み。1199px 以下は display: contents（RacerProfile.css）
            <div className="racer-profile-top">
              {todayRuns}
              {summaryBlock}
            </div>
          )}
          {/* 級の札と注の出走表の勝率は最新の出走から取る。札が無いだけだと「級なし」に見えるので失敗と書く。遅れて出ても名前・要約・
              PC の左の目次が動かないよう、要約の直後に置く */}
          {data.latestFailed && (
            <InlineFetchError message={latestFailedMessage(Boolean(summaryBlock && summary?.grade))} onRetry={onRetryData} />
          )}
          {data.profile && !wide && <RacerPageToc />}
          {body}
        </div>
      </div>
    </>
  );
}

export function RacerProfileFailed({ racerId }) {
  return (
    <div className="racer-profile-error">
      {/* 内部のエラー文（Failed to fetch 等）は出さない。通信の失敗か選手がいないのか読めないため（ファン評価 GS00 2周目） */}
      <DataFetchError
        detail={`登録番号${racerId}の選手を読み込めませんでした。`}
      />
      <p>
        <Link to="/racers">選手一覧から探す →</Link>
      </p>
    </div>
  );
}
