import {
  RacerProfileHeader,
  RacerProfileCard,
  RacerMotorStatusCard,
  RacerPerformanceStats,
  RacerNewsList,
  RacerOfficialStats,
} from "../components/racer";
import { RacerPageToc } from "../components/racer/RacerPageToc";
import RacerFrontTaking from "../components/racer/RacerFrontTaking";
import RacerSummaryBlock from "../components/racer/RacerSummaryBlock";
import RacerTodayRuns from "../components/racer/RacerTodayRuns";
import RacerMeetStanding from "../components/racer/RacerMeetStanding";
import RacerMeetFinishLine from "../components/racer/RacerMeetFinishLine";
import { Link } from "react-router-dom";
import DataFetchError from "../components/DataFetchError";
import InlineFetchError from "../components/InlineFetchError";

function PeriodSection({ periodFailed, periodRows, onRetry, racerName, courseBaseline }) {
  if (periodFailed) return <InlineFetchError onRetry={onRetry} />;
  return (
    periodRows && (
      <RacerOfficialStats rows={periodRows} racerName={racerName} courseBaseline={courseBaseline} />
    )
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
}) {
  return (
    <>
      <RacerProfileHeader
        profile={data.profile}
        grade={data.grade}
        racerId={racerId}
        isInya={front.frontTaking?.isInya === true}
      />
      {/* PC（1200px 以上）で今日の出走｜成績の要約の2列にする包み。1199px 以下は display: contents（RacerProfile.css） */}
      <div className="racer-profile-top">
        {data.profile && <RacerTodayRuns racerId={racerId} periodRows={period.periodRows} />}
        {data.profile && !period.periodFailed && (
          <RacerSummaryBlock
            racerId={racerId}
            grade={data.grade}
            // 期別の行が届く前は undefined（取得中）、届いて出走が無ければ null
            summary={period.periodRows ? summary : undefined}
            front={front.frontTaking}
          />
        )}
      </div>
      {data.profile && <RacerPageToc />}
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
      {data.profile && <RacerMeetStanding racerId={racerId} />}
      {/* 今節の着順を線で（P-05）。同じく遅れて届くので「今節」の段の下 */}
      {data.profile && <RacerMeetFinishLine racerId={racerId} />}
      <div id="racer-official">
        <PeriodSection
          periodFailed={period.periodFailed}
          periodRows={period.periodRows}
          onRetry={period.retryPeriod}
          racerName={data.profile ? displayName : null}
          courseBaseline={period.courseBaseline}
        />
      </div>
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
      {/* ニュースが0件の選手（プロフィールがある）には節ごと出さない。プロフィールが無い選手のページは
          全体が空の状態なので、空の案内を残す（e2e/smoke/racers.spec.js が固定） */}
      {(!data.profile || data.news?.length > 0) && (
        <div id="racer-news">
          <RacerNewsList news={data.news} />
        </div>
      )}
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
