import { useReducer } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import BetTypeCompare from "../race/assist/BetTypeCompare";
import BetTypeTabs from "../race/assist/BetTypeTabs";
import { BetSummaryOddsNotes } from "../race/assist/BetSummaryNotes";
import MarkGrid from "../race/assist/MarkGrid";
import { betNotes, buildCompareRows } from "../race/assist/assistPageValues";
import { useAssistBets, useAssistSessionSave } from "../race/assist/useAssistPage";
import { useThinkingAssistData } from "../../hooks/useThinkingAssistData";
import { assistBetType, betForm, betTypeComposite, boxBets, compositeText, ticketLabel } from "../../utils/assistModel";
import { formatOdds, popularityRanks } from "../../utils/oddsMath";
import { formatObservedTime } from "../../utils/weatherInfo";
import { loadAssistSession } from "../../utils/assistSession";
import { createAssistReducer, initialState } from "../../pure/predictionAssistState";
import { ASSIST_COPY as C } from "../../data/thinkingAssistCopy";
// マス・券種のタブ・券種で比べるの表の見た目は思考アシストの CSS のまま使う（写すと規則が二重になる）
import "../race/assist/ThinkingAssist.css";
import "./MyRaceBetTicket.css";

/**
 * /my のレースボード「買い目（マークシート・券種で比べる）」（race-board.md §3 `myRace.bet.ticket`）。
 * 選んだ買い目・券種は思考アシストと同じ（同じタブの sessionStorage、utils/assistSession.js）。片方で組むともう片方を開いた時に同じ組が出る。
 * 予算と配分（金額・払戻・トリガミ）は置かない（オーナー 2026-12-13）。思考アシストの GA4 の操作の事象は送らない（/my の計測は my_race_open だけ）
 */
const reducer = createAssistReducer({ boxBets, assistBetType });
const initState = (raceId) => ({ ...initialState, ...(loadAssistSession(raceId) ?? {}) });

// 拡連複は odds が下限、range が公式の幅（BetSummaryTable と同じ書き方）
function oddsCell(ticket, odds, range) {
  const w = range?.[ticket];
  if (w?.high != null) return C.oddsRange(formatOdds(w.low), formatOdds(w.high));
  return odds[ticket] == null ? "—" : formatOdds(odds[ticket]);
}

function TicketOdds({ tickets, typeOdds, type }) {
  const odds = typeOdds?.odds ?? {};
  const ranks = popularityRanks(odds);
  return (
    <table className="ta-table my-bet-ticket__odds">
      <thead>
        <tr><th scope="col">{C.colTicket}</th><th scope="col">{C.colOdds}</th><th scope="col">{C.colPopularity}</th></tr>
      </thead>
      <tbody>
        {tickets.map((t) => (
          <tr key={t}>
            <td className="ta-num">{ticketLabel(t, type.ordered)}</td>
            <td className="ta-num">{oddsCell(t, odds, type.range ? typeOdds?.range : null)}</td>
            <td className="ta-num">{ranks.get(t) ? C.popularity(ranks.get(t)) : "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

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

// 式・点数・合成オッズの行と、組ごとのオッズ・人気（オッズが無ければ発売前・失敗の一文）
function TicketSummary({ bets, type, tickets, typeOdds, composite, notes }) {
  const c = compositeText(composite);
  return (
    <>
      <p className="ta-num my-bet-ticket__line" style={{ margin: 0 }}>
        <b>{`${C.betTypeLabels[type.id]} ${betForm(bets, type.legs, type.ordered)}（${tickets.length}点）`}</b>
        {c && <span> {C.composite(c)}</span>}
      </p>
      {notes.removedNote && <p className="ta-warn">{notes.removedNote}</p>}
      {tickets.length === 0 && <p className="ta-note">{C.betEmptyFor(type.legs, type.ordered)}</p>}
      {tickets.length > 0 && (typeOdds ? <TicketOdds tickets={tickets} typeOdds={typeOdds} type={type} /> : <p className="ta-note">{notes.oddsNote}</p>)}
    </>
  );
}

function TicketBody({ state, dispatch, data }) {
  const { t } = useTranslation();
  const { bets, betType: type, tickets } = useAssistBets(state, data);
  const typeOdds = data.odds.data?.byType?.[type.id] ?? null;
  const composite = type.range ? null : betTypeComposite(type, typeOdds?.odds ?? null, tickets);
  const onBetType = (id) => dispatch({ type: "betType", betType: id });
  return (
    <div className="my-bet-ticket" data-testid="my-race-bet-ticket">
      {/* 狭い部品は pick → summary → compare → notes の縦（order）。広い部品は左=組む所＋券種で比べる、右=式・オッズ＋注記（CSS） */}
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
            <TicketSummary bets={bets} type={type} tickets={tickets} typeOdds={typeOdds} composite={composite} notes={betNotes(state, data, type, tickets)} />
          </div>
          <div className="my-bet-ticket__notes">
            <BetSummaryOddsNotes composite={composite} oddsFinalFailed={data.odds.data?.finalFailed === true}
              finished={Boolean(data.racecard.data?.result?.finished)} oddsFinal={typeOdds?.final === true} oddsAt={formatObservedTime(typeOdds?.capturedAt)} />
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
