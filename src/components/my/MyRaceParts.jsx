import { useTranslation } from "react-i18next";
import { useAssistMeetBoard } from "../../hooks/useAssistMeetBoard";
import { useIndicatorLayout } from "../../hooks/useIndicatorLayout.js";
import { itemKey } from "../../pure/indicatorLayout.js";
import { viewOf } from "../../pure/layoutView.js";
import { MY_RACE_CATALOG, MY_RACE_SCENE } from "../../pure/myRaceParts.js";
import { FETCH_FAILED_ERROR } from "../../hooks/useDatePredictions";
import { meetScoreState } from "../../pure/myMeetScoreState.js";
import { seriesDailyRates } from "../../pure/seriesDailyRates.js";
import { parseRaceId } from "../../utils/raceId";
import InlineFetchError from "../InlineFetchError";
import SeriesTrendChart from "../race/assist/SeriesTrendChart";
import "./MyRaceMeetScore.css";
import MyRaceBefore from "./MyRaceBefore.jsx";
import MyRaceBeforeStart from "./MyRaceBeforeStart.jsx";
import MyRaceBeforeWater from "./MyRaceBeforeWater.jsx";
import MyRaceCourse1Loss from "./MyRaceCourse1Loss.jsx";
import MyRaceNigeSim from "./MyRaceNigeSim.jsx";
import MyRaceEntryCourse from "./MyRaceEntryCourse.jsx";
import MyRaceVenueTendency from "./MyRaceVenueTendency.jsx";
import MyRacePitReport from "./MyRacePitReport.jsx";
import MyRaceMotorTop2Rate from "./MyRaceMotorTop2Rate.jsx";
import MyRaceCourse from "./MyRaceCourse.jsx";
import MyRacePeriodWinRate from "./MyRacePeriodWinRate.jsx";

/**
 * /my のレースボードの部品の中身（docs/design/my-dashboard/race-board.md §3〜§5）。
 * 部品ごとに関数を1つ置き、R1c・R2・R3b・R4 を別々の枝で並べて書けるようにしてある（オーナー 2026-12-12「並列にできるものは並列に」）。
 * 各枝は自分の関数の中身と、訳の `myBoard.raceBody.<枠>` の中だけを変える。込み入るなら自分の部品の新しいファイルへ出し、ここはそれを呼ぶ1行にする。
 * card の id と中身の対応は MyRaceBoard.jsx の RACE_PART_BODIES（react-refresh の決まりで部品でない物はここから出さない）。
 * 表に無い部品（公開の後に足す R2〜R5 の残り）は呼び手が仮の1行を出す
 */

/** 展示（展示タイム・一周・まわり足・直線・チルト・部品交換・展示 ST。直前情報タブの表） */
export function MyRaceBeforePart({ raceId }) {
  return <MyRaceBefore raceId={raceId} />;
}

/** スタート（展示の隊形・平均ST・F本数・出遅率） */
export function MyRaceBeforeStartPart({ raceId }) {
  return <MyRaceBeforeStart raceId={raceId} />;
}

/** 水面と進入（天候・気温水温・風・波・展示進入の帯） */
export function MyRaceBeforeWaterPart({ raceId }) {
  return <MyRaceBeforeWater raceId={raceId} />;
}

import MyRaceRecent10 from "./MyRaceRecent10.jsx";

/** R1c: 直近10走の着順 */
export function MyRaceRecent10Part({ raceId }) {
  return <MyRaceRecent10 raceId={raceId} />;
}

/** R2: 期別の勝率（線は src/components/common/TrendLegend.jsx） */
export function MyRacePeriodWinRatePart({ raceId }) {
  return <MyRacePeriodWinRate raceId={raceId} />;
}

/** 期別の2連率・平均ST（指標1つが1部品。線は期別の勝率と同じ） */
export function MyRacePeriodTop2RatePart({ raceId }) {
  return <MyRacePeriodWinRate raceId={raceId} only="top2Rate" />;
}
export function MyRacePeriodTop3RatePart({ raceId }) {
  return <MyRacePeriodWinRate raceId={raceId} only="top3Rate" />;
}
export function MyRacePeriodAvgStPart({ raceId }) {
  return <MyRacePeriodWinRate raceId={raceId} only="avgSt" />;
}

// 期別の推移の切り替え（design.md §1。期別の4部品は残す）。選びは部品の保存の view（layoutView.js）
const TREND_METRICS = Object.freeze(["winRate", "top2Rate", "top3Rate", "avgSt"]);

/** 期別の推移: [勝率｜2連率｜3連率｜平均ST] を切り替える6艇の線。押した指標は保存に残る */
export function MyRacePeriodTrendPart({ raceId, item }) {
  const { view } = useIndicatorLayout(MY_RACE_SCENE, MY_RACE_CATALOG);
  const key = itemKey(item, MY_RACE_CATALOG);
  return (
    <MyRacePeriodWinRate raceId={raceId} only={null} metrics={TREND_METRICS}
      metric={viewOf(item, TREND_METRICS, "winRate")} onMetric={(m) => view(key, m)} />
  );
}

// 枠別・コース別（design.md §1・§8 の6）。個別の4つは切り替えの無い同じ表、切り替えは選びを部品の保存の view に残す
const COURSE_METRICS = Object.freeze(["winRate", "top2Rate", "top3Rate", "avgSt"]);

export function MyRaceCourseFirstRatePart({ raceId }) {
  return <MyRaceCourse raceId={raceId} only="winRate" />;
}
export function MyRaceCourseTop2RatePart({ raceId }) {
  return <MyRaceCourse raceId={raceId} only="top2Rate" />;
}
export function MyRaceCourseTop3RatePart({ raceId }) {
  return <MyRaceCourse raceId={raceId} only="top3Rate" />;
}
export function MyRaceCourseAvgStPart({ raceId }) {
  return <MyRaceCourse raceId={raceId} only="avgSt" />;
}

/** 枠別・コース別（切り替え）: [1着率｜2連率｜3連率｜平均ST]。押した指標は保存に残る */
export function MyRaceCourseStatsPart({ raceId, item }) {
  const { view } = useIndicatorLayout(MY_RACE_SCENE, MY_RACE_CATALOG);
  const key = itemKey(item, MY_RACE_CATALOG);
  return (
    <MyRaceCourse raceId={raceId} only={viewOf(item, COURSE_METRICS, "winRate")} metrics={COURSE_METRICS}
      onMetric={(m) => view(key, m)} />
  );
}

/**
 * R3b: 今節の得点率と準優の目安。描くのは思考アシストの SeriesTrendChart（R-205 承認済み。取得は今節タブ・深掘りと同じ鍵で共有）。
 * 1日分だけ・節の外は「今節の走はまだ無い」、予選の後のレースは「予選の終わりまで」と添える（race-board.md §3 部品の状態）
 */
// 状態の決め方に要る値（線の本数・日数）を、節の取得と出走表から出す
function meetScoreStateOf({ board, players, raceDate, playersLoading, playersError }) {
  const { days, byRacer } = board.status === "ready"
    ? seriesDailyRates(board.data, players.map((p) => p.racerId), raceDate)
    : { days: [], byRacer: new Map() };
  return meetScoreState({
    boardStatus: board.status,
    playersError,
    playersLoading,
    playersFetchFailedError: FETCH_FAILED_ERROR,
    days: days.length,
    hasLine: days.length >= 2 && [...byRacer.values()].some((rates) => rates.some((v) => v !== null)),
  });
}

// 図でない状態の一文（読み込み中は枠、ほかは一文）
const MEET_SCORE_NOTES = Object.freeze({
  loading: "myBoard.raceBody.meet.loading",
  "one-day": "myBoard.raceBody.meet.oneDay",
  empty: "myBoard.raceBody.meet.empty",
});

function MeetScoreChart({ raceId, board, raceDate }) {
  const { t } = useTranslation();
  const prelimEndDay = board.data?.prelimEndRaceId?.slice(0, 10) ?? null;
  return (
    <div className="my-meet-score">
      <dl style={{ margin: 0 }}>
        <SeriesTrendChart raceId={raceId} boat={null} standalone />
      </dl>
      {prelimEndDay && prelimEndDay < raceDate && <p className="ta-note">{t("myBoard.raceBody.meet.prelimEnd")}</p>}
    </div>
  );
}

export function MyRaceMeetScorePart({ raceId }) {
  const { t } = useTranslation();
  const { board, players, playersLoading, playersError } = useAssistMeetBoard(raceId, true);
  const raceDate = parseRaceId(raceId)?.date ?? "";
  const state = meetScoreStateOf({ board, players, raceDate, playersLoading, playersError });
  if (state === "board-error") return <InlineFetchError onRetry={board.retry} />;
  // 出走表（6人の選手）の取得失敗。取り直しはページごと（useDatePredictions に取り直しは無い）
  if (state === "players-error") return <InlineFetchError onRetry={() => window.location.reload()} />;
  if (state === "chart") return <MeetScoreChart raceId={raceId} board={board} raceDate={raceDate} />;
  const loading = state === "loading";
  return (
    <p className={loading ? "my-part-loading" : "my-meet-score__empty"} aria-busy={loading || undefined}>
      {t(MEET_SCORE_NOTES[state])}
    </p>
  );
}

/** R4: モーター2連率の推移（公式の累積） */
export function MyRaceMotorTop2RatePart({ raceId }) {
  return <MyRaceMotorTop2Rate raceId={raceId} />;
}

/** モーター3連率の推移（公式の累積。2連率と同じ取りと図） */
export function MyRaceMotorTop3RatePart({ raceId }) {
  return <MyRaceMotorTop2Rate raceId={raceId} metric="top3Rate" />;
}

// モーターの推移の切り替え（[2連率｜3連率]。個別の2つは残す）。選びは部品の保存の view
const MOTOR_METRICS = Object.freeze(["top2Rate", "top3Rate"]);

/** モーターの推移（切り替え）: 押した率は保存に残る */
export function MyRaceMotorTrendPart({ raceId, item }) {
  const { view } = useIndicatorLayout(MY_RACE_SCENE, MY_RACE_CATALOG);
  const key = itemKey(item, MY_RACE_CATALOG);
  return (
    <MyRaceMotorTop2Rate raceId={raceId} metric={viewOf(item, MOTOR_METRICS, "top2Rate")} metrics={MOTOR_METRICS}
      onMetric={(m) => view(key, m)} />
  );
}

/** 1号艇のまくられ・差され（レース詳細の部品を同じ props で） */
export function MyRaceNigeLossPart({ raceId }) {
  return <MyRaceCourse1Loss raceId={raceId} />;
}

/** 逃げシミュレーション */
export function MyRaceNigeSimPart({ raceId }) {
  return <MyRaceNigeSim raceId={raceId} />;
}

/** 進入の割合・前付け */
export function MyRaceEntryCoursePart({ raceId }) {
  return <MyRaceEntryCourse raceId={raceId} />;
}

/** 会場×枠番の傾向 */
export function MyRaceVenueTendencyPart({ raceId }) {
  return <MyRaceVenueTendency raceId={raceId} />;
}

/** ピットレポート */
export function MyRacePitReportPart({ raceId }) {
  return <MyRacePitReport raceId={raceId} />;
}
