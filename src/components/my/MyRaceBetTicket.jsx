import { useReducer } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import BetTypeCompare from "../race/assist/BetTypeCompare";
import BetTypeTabs from "../race/assist/BetTypeTabs";
import BetSummary from "../race/assist/BetSummary";
import MarkGrid from "../race/assist/MarkGrid";
import { betNotes, buildCompareRows } from "../race/assist/assistPageValues";
import { useAssistBets, useAssistSessionSave } from "../race/assist/useAssistPage";
import { useThinkingAssistData } from "../../hooks/useThinkingAssistData";
import { assistBetType, betForm, betTypeComposite, boxBets, compositeText } from "../../utils/assistModel";
import { formatObservedTime } from "../../utils/weatherInfo";
import { loadAssistSession } from "../../utils/assistSession";
import { buildBetSummary, createAssistReducer, initialState } from "../../pure/predictionAssistState";
import { ASSIST_COPY as C } from "../../data/thinkingAssistCopy";
// マス・券種のタブ・券種で比べるの表の見た目は思考アシストの CSS のまま使う（写すと規則が二重になる）
import "../race/assist/ThinkingAssist.css";
import "./MyRaceBetTicket.css";

/**
 * /my のレースボード「買い目（マークシート・券種で比べる）」（race-board.md §3 `myRace.bet.ticket`）。
 * 選んだ買い目・券種は思考アシストと同じ（同じタブの sessionStorage、utils/assistSession.js）。片方で組むともう片方を開いた時に同じ組が出る。
 * 予算と配分（均等買い・均等払戻・金額・払戻・トリガミ）は思考アシストの BetSummary をそのまま置く（オーナー 2026-12-16「myの買い目でも均等買いや均等払い戻しが選べるように」。
 * 12/13 の「置かない」を改めた）。予算・配分の選びも同じタブの sessionStorage に残る。思考アシストの GA4 の操作の事象は送らない（/my の計測は my_race_open だけ）
 */
const reducer = createAssistReducer({ boxBets, assistBetType });
const initState = (raceId) => ({ ...initialState, ...(loadAssistSession(raceId) ?? {}) });

// 券種のタブ・マス・ボックスの近道（MarkSheet の上半分と同じ並び）
function TicketPick({ state, dispatch, bets, type, absentBoats, onBetType }) {
  const picked = new Set([1, 2, 3].slice(0, type.legs).flatMap((k) => [...bets[k]]));
  return (
    <>
      <BetTypeTabs betType={type.id} onBetType={onBetType} />
      <MarkGrid type={type} bets={bets} absentBoats={absentBoats} onToggle={(pos, boat) => dispatch({ type: "toggleBet", pos, boat })} />
      {type.legs < 3 && <p className="ta-note">{C.legUnused(C.betTypeLabels[type.id], type.ordered)}</p>}
      <div className="ta-box-short">
        <button type="button" disabled={picked.size < type.legs} onClick={() => dispatch({ type: "box" })}>{C.boxButton}</button>
        {state.boxUndo != null && <button type="button" onClick={() => dispatch({ type: "undoBox" })}>{C.boxUndo}</button>}
      </div>
    </>
  );
}

// 式・点数・合成オッズの行。組ごとのオッズ・人気・金額・払戻と予算・配分は思考アシストの BetSummary（オッズが無ければ発売前・失敗の一文もそこ）
function TicketSummary({ bets, type, tickets, composite, notes }) {
  const c = compositeText(composite);
  return (
    <>
      <p className="ta-num my-bet-ticket__line" style={{ margin: 0 }}>
        <b>{`${C.betTypeLabels[type.id]} ${betForm(bets, type.legs, type.ordered)}（${tickets.length}点）`}</b>
        {c && <span> {C.composite(c)}</span>}
      </p>
      {notes.removedNote && <p className="ta-warn">{notes.removedNote}</p>}
      {tickets.length === 0 && <p className="ta-note">{C.betEmptyFor(type.legs, type.ordered)}</p>}
    </>
  );
}

function TicketBody({ state, dispatch, data }) {
  const { t } = useTranslation();
  const { bets, betType: type, tickets } = useAssistBets(state, data);
  const typeOdds = data.odds.data?.byType?.[type.id] ?? null;
  const composite = type.range ? null : betTypeComposite(type, typeOdds?.odds ?? null, tickets);
  const onBetType = (id) => dispatch({ type: "betType", betType: id });
  const notes = betNotes(state, data, type, tickets);
  const summary = buildBetSummary({
    tickets, betOdds: typeOdds?.odds ?? {}, typeOdds, betType: type, data, state,
    betOddsAt: formatObservedTime(typeOdds?.capturedAt), oddsNote: notes.oddsNote, race: data.racecard.data, dispatch,
  });
  return (
    <div className="my-bet-ticket" data-testid="my-race-bet-ticket">
      {/* 狭い部品は pick → summary → budget → compare → notes の縦（order）。広い部品は左=組む所＋券種で比べる、右=式・オッズ・予算と配分・注記（CSS） */}
      <div className="my-bet-ticket__cols">
        <div className="my-bet-ticket__left">
          <div className="my-bet-ticket__pick">
            <TicketPick state={state} dispatch={dispatch} bets={bets} type={type} absentBoats={data.absentBoats} onBetType={onBetType} />
          </div>
          {/* 0点の時は比べる表を出さない（5行とも0点で、ボードを1画面分押し下げる。ファン評価 P2）。上の式の行が「候補を入れると出る」を言う */}
          {tickets.length > 0 && (
            <div className="my-bet-ticket__compare">
              <BetTypeCompare rows={buildCompareRows(state, data, bets)} betType={type.id} onBetType={onBetType} />
            </div>
          )}
        </div>
        <div className="my-bet-ticket__right">
          <div className="my-bet-ticket__summary">
            <TicketSummary bets={bets} type={type} tickets={tickets} composite={composite} notes={notes} />
          </div>
          {tickets.length > 0 && (
            <div className="my-bet-ticket__budget">
              <BetSummary {...summary} />
            </div>
          )}
          <div className="my-bet-ticket__notes">
            <p className="ta-note">{t("myBoard.raceBody.bet.shared")}</p>
            <p className="ta-note my-bet-ticket__disc">{t("myBoard.raceBody.bet.ticketDisclaimer")}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function MyRaceBetTicket({ raceId }) {
  const [state, dispatch] = useReducer(reducer, raceId, initState);
  useAssistSessionSave(raceId, state);
  const data = useThinkingAssistData(raceId, { stage: state.stage });
  // 出走表の失敗。取り直しはページごと（useDatePredictions に取り直しは無い。今節の得点率の部品と同じ）
  if (data.racecard.status === "error") return <InlineFetchError onRetry={() => window.location.reload()} />;
  if (data.racecard.status === "loading" || data.odds.status === "loading" || data.exhibition.status === "loading") {
    return <div className="my-part-loading" aria-hidden="true" />;
  }
  if (!data.racecard.data) return <p className="ta-note my-bet-ticket__empty">{C.raceNotFound}</p>;
  return <TicketBody state={state} dispatch={dispatch} data={data} />;
}
