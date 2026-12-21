import { useTranslation } from "react-i18next";
import { useAssistMeetBoard } from "../../hooks/useAssistMeetBoard";
import { FETCH_FAILED_ERROR } from "../../hooks/useDatePredictions";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import { useMyRaceEntry } from "../../hooks/useMyRaceEntry.js";
import { meetScoreState } from "../../pure/myMeetScoreState.js";
import { finishMarkKeyOf } from "../../utils/prevResult";
import InlineFetchError from "../InlineFetchError";
import { buildMarkNotes, buildMeetModel } from "../race/RaceMeetTabModel";
import RaceMeetTabCompare from "../race/RaceMeetTabCompare";
import "../race/RaceMeetTab.css";
import "./MyRaceRaceCards.css";
import "./MyRaceMeetRank.css";

// 句点の後に空白を入れない言語（今節タブと同じ、BOA-738）
const CJK_SENTENCE_LANGS = new Set(["ja", "zh-TW"]);
const NOOP = () => {};

function Loaded({ raceId, race, sortedPlayers, board }) {
  const { t, i18n } = useTranslation();
  const localize = useLocalizedPath();
  const finishLabelOf = (finish) => {
    if (typeof finish !== "string") return finish;
    const key = finishMarkKeyOf(finish);
    return key ? t(`dataTable.prevMark.${key}`) : finish;
  };
  // 今節タブの RaceMeetTab と同じ入力で6艇の今節のモデルを作る。選んだ艇は無く（行を押しても動かさない）、下の詳細は出さない
  const base = {
    t, language: i18n.language, sp: CJK_SENTENCE_LANGS.has(i18n.language) ? "" : " ", board, records: undefined, raceId,
    venueCode: race.venueCode, sortedPlayers, selectedPlayer: sortedPlayers[0], selectedBoat: null, onFocusBoat: NOOP,
    isCancelled: false, localize, finishLabelOf, trendMetric: "st", setTrendMetric: NOOP, forecastScroll: null,
  };
  const model = { ...base, ...buildMeetModel(base) };
  const m = { ...model, markNotes: buildMarkNotes(model) };
  m.hasMarkNotes = m.markNotes.length > 0;
  return <div className="race-meet-tab my-race-card my-meet-rank" data-testid="my-race-meet-rank"><RaceMeetTabCompare m={m} /></div>;
}

/**
 * /my のレースボード「今節の順位表」（myRace.meet.rank。候補 C4）。元は今節タブの6艇の比較表（得点率・節内順位・前検）。
 * 取得は今節の ST の推移・今節の得点率の部品と同じ getMeetScoreboard（キャッシュ共有）。
 * 行は艇を選ぶ押しボタンだが、/my には選んだ艇を受ける先が無いので何も起きない。今節の走が1件も無いときは空の1行（元は何も出さない）
 */
export default function MyRaceMeetRank({ raceId }) {
  const { t } = useTranslation();
  const { race, sortedPlayers, loading, failed } = useMyRaceEntry(raceId);
  const { board, playersError, playersLoading } = useAssistMeetBoard(raceId, true);
  const state = meetScoreState({
    boardStatus: board.status, playersError, playersLoading, playersFetchFailedError: FETCH_FAILED_ERROR, days: 0, hasLine: true,
  });
  if (failed || state === "players-error") return <InlineFetchError onRetry={() => window.location.reload()} />;
  if (state === "board-error") return <InlineFetchError onRetry={board.retry} />;
  if (state === "loading" || loading || !race) return <p className="my-part-loading" aria-busy="true">{t("myBoard.raceBody.meet.loading")}</p>;
  if (!board.data) return <p className="my-meet-score__empty">{t("myBoard.raceBody.meet.empty")}</p>;
  return <Loaded key={raceId} raceId={raceId} race={race} sortedPlayers={sortedPlayers} board={board.data} />;
}
