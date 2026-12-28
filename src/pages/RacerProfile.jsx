import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import Header from "../components/Header";
import RacerStructuredData from "../components/RacerStructuredData";
import { useRobotsMeta } from "../hooks/useRobotsMeta";
import { useSocialMeta } from "../hooks/useSocialMeta";
import {
  isRacerIndexable,
  RACER_INDEX_ACTIVE_DAYS,
} from "../utils/racerIndexPolicy";
import { getDaysAgoJST, getTodayJST, isToday } from "../utils/dateUtils";
import {
  useRacerPageData,
  useRacerStats,
  useRacerMotor,
  useRacerPeriodStats,
  useRacerFrontTaking,
  useCourseWinRateNational,
} from "./RacerProfileData.js";
import {
  isRacerIdFormat,
  isSnapshotReady,
  buildIndexInput,
  buildSocialMeta,
  pickTodayVenue,
} from "./RacerProfileMeta.js";
import { buildRacerSummary } from "../pure/racerOfficialPeriodStats.js";
import { racerPageMeta } from "../pure/racerPageHead.js";
import RacerProfileLoading from "./RacerProfileLoading.jsx";
import RacerProfileLoaded, { RacerProfileFailed } from "./RacerProfileLoaded.jsx";
import "./RacerProfile.css";

export default function RacerProfile() {
  const { racerId } = useParams();
  const validId = isRacerIdFormat(racerId);
  const { data, loading, error, incomplete, retry } = useRacerPageData(racerId, validId);
  // 名前・プロフィール・公式の期別成績を先に取り、残りは土台が終わってから（失敗で終わっても始める）
  const ready = !loading;
  const { stats, statsLoading } = useRacerStats(racerId, validId, ready);
  const [historyLoad, setHistoryLoad] = useState(null);
  const { motorState, motorStatus } = useRacerMotor(racerId, validId, ready);
  const historyState = historyLoad?.racerId === racerId ? historyLoad.state : "loading";
  const periodStats = useRacerPeriodStats(racerId, validId);
  // 進入コース別成績（公式）の差の基準（全選手の同じコース、直近3期）。期別の節にまとめて渡す
  const courseBaseline = useCourseWinRateNational(ready);
  const period = { ...periodStats, courseBaseline };
  const front = useRacerFrontTaking(racerId, validId, ready);

  // インデックス判定は sitemap と共通（src/utils/racerIndexPolicy.js）。ニュースがある選手、または
  // 現役の A1 選手（最新の出走が A1 で直近30日以内）を index にする（集客レーン、2026-10-02）。
  // 入力の組み立ては buildIndexInput（RacerProfileMeta.js）
  const indexable = isRacerIndexable(
    buildIndexInput(data, getDaysAgoJST(RACER_INDEX_ACTIVE_DAYS)),
  );
  // 取得に失敗したときは noindex にしない。失敗は「index にしない選手」の証拠ではない。
  // 2026-10-03 の Googlebot の描画で、条件を満たす現役 A1 の85人が取得の失敗の画面（全員同じ中身）で
  // noindex になり、Search Console で同じ1ページを canonical にされたまま残った（inspect 10/25）
  // 級・ニュースだけの失敗（incomplete）も同じ。判定の材料が欠けている
  useRobotsMeta(!loading && !incomplete && !indexable);

  // 今節のモーター状況（直近出走）の日付が本日なら、その会場を選手ページの
  // 会場フィルタで「本日出走」として案内する（会場フィルタが全24会場から
  // 選べるようになったことに伴うフィードバック対応）。dateは
  // getRacerCurrentMotorStatus側でparseRaceId済みの値をそのまま使う
  // （race_idの再パース・文字列sliceを重複させない）
  const todayVenueCode = pickTodayVenue(motorStatus, isToday);

  // 期別の値が届く前は今の文のまま、届いたら勝率等を足した文に差し替える（BOA-1688）。
  // 期は公式が今日使っている期（2026-12-02 オーナー）。頭・題名・平均ST（公式）が同じ期を指す
  const summary = buildRacerSummary(period.periodRows, getTodayJST());
  const { displayName, title, description, canonicalUrl } = racerPageMeta(data, racerId, summary);
  useSocialMeta(buildSocialMeta({ loading, error, data, title, description, canonicalUrl }));
  // 失敗の表示が入った画面は AI 向けのスナップショットに残さない
  const snapshotReady = isSnapshotReady({
    loading, error: incomplete, data, statsLoading, stats, motorState, historyState,
  });

  return (
    <>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={canonicalUrl} />
      {data?.profile && (
        <RacerStructuredData
          profile={data.profile}
          racerId={racerId}
          dateModified={summary?.dateModified ?? null}
        />
      )}

      <Header />

      <div
        className="racer-profile-page"
        data-snapshot-motor={motorState}
        data-snapshot-ready={snapshotReady ? "true" : undefined}
      >
        <nav className="racer-profile-breadcrumb">
          <Link to="/">← ホームに戻る</Link>
          <Link to="/racers">選手一覧へ →</Link>
        </nav>

        {loading && <RacerProfileLoading racerId={racerId} />}
        {error && <RacerProfileFailed racerId={racerId} />}

        {!loading && !error && (
          <RacerProfileLoaded
            racerId={racerId}
            data={data}
            onRetryData={retry}
            displayName={displayName}
            front={front}
            period={period}
            summary={summary}
            motorStatus={motorStatus}
            stats={stats}
            statsLoading={statsLoading}
            todayVenueCode={todayVenueCode}
            onHistoryStateChange={setHistoryLoad}
          />
        )}
      </div>
    </>
  );
}
