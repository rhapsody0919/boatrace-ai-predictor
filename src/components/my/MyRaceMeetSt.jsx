import { useTranslation } from "react-i18next";
import { useAssistMeetBoard } from "../../hooks/useAssistMeetBoard";
import { FETCH_FAILED_ERROR } from "../../hooks/useDatePredictions";
import { meetScoreState } from "../../pure/myMeetScoreState.js";
import { mdOf } from "../../pure/meetTrendRows.js";
import { finishMarkKeyOf } from "../../utils/prevResult";
import InlineFetchError from "../InlineFetchError";
import { buildTrendModel } from "../race/RaceMeetTabTrendModel";
import { TrendDayChart } from "../race/RaceMeetTabTrend";
import "../race/RaceMeetTab.css";

/**
 * /my のレースボードの「今節の ST の推移」（R3c、docs/design/my-dashboard/race-board.md §3）。
 * 描くのは今節タブの6艇の推移の図（RaceMeetTabTrend の TrendDayChart。ST の指標）で、値の作り方も同じ純関数（buildTrendModel）。
 * 艇を選んでいない状態（6本を同じ太さ。吹き出しは出ない）で描く。艇の選び `?boat=` は /my のレーンの持ち物で、入ったら selectedBoat に渡す。取得は今節タブ・思考アシストの深掘りと同じ getMeetScoreboard（キャッシュ共有）。2点に満たなければ図を出さない（今節タブと同じ）
 */
export default function MyRaceMeetSt({ raceId }) {
  const { t } = useTranslation();
  const { board, players, playersLoading, playersError } = useAssistMeetBoard(raceId, true);
  const ready = board.status === "ready";
  const sortedPlayers = players.map((p) => ({ number: p.boat, racerId: p.racerId })).sort((a, b) => a.number - b.number);
  const model = ready
    ? buildTrendModel({ board: board.data, sortedPlayers, raceId, trendMetric: "st", noRaceDays: board.data?.noRaceDays ?? [] })
    : null;
  const hasChart = model?.trendDomain != null && model.trendRows.some((r) => r.runs.length > 0);
  const state = meetScoreState({
    boardStatus: board.status,
    playersError,
    playersLoading,
    playersFetchFailedError: FETCH_FAILED_ERROR,
    days: 0,
    hasLine: hasChart,
  });
  if (state === "board-error") return <InlineFetchError onRetry={board.retry} />;
  if (state === "players-error") return <InlineFetchError onRetry={() => window.location.reload()} />;
  if (state === "loading") return <p className="my-part-loading" aria-busy="true">{t("myBoard.raceBody.meet.loading")}</p>;
  if (state === "empty") return <p className="my-meet-score__empty">{t("myBoard.raceBody.meet.empty")}</p>;
  // 着順の欄の公式の記号（エ・転 等）を言語ごとの表記にする（今節タブの finishLabelOf と同じ）
  const finishLabelOf = (finish) => {
    if (typeof finish !== "string") return finish;
    const key = finishMarkKeyOf(finish);
    return key ? t(`dataTable.prevMark.${key}`) : finish;
  };
  return (
    <div className="race-meet-tab">
      <p className="my-meet-score__empty">{t("myBoard.raceBody.meet.stSubtitle")}</p>
      <TrendDayChart m={{ ...model, t, finishLabelOf, selectedBoat: null, meetRows: [] }} />
      {/* 目盛りから抜けた日（レースが1つも行われなかった日）の理由。今節タブの TrendRange と同じ訳（線がつながって見える理由） */}
      {model.trendNoRaceDays.length > 0 && (
        <p className="my-meet-score__empty">
          {t("meetTab.compareTrendNoRaceDays", { days: model.trendNoRaceDays.map(mdOf).join(t("meetTab.listSeparator")) })}
        </p>
      )}
    </div>
  );
}
