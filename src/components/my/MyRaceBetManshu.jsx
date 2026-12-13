import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import { BetManshuBody } from "../race/assist/BetManshu";
import { useThinkingAssistData } from "../../hooks/useThinkingAssistData";
import { assistV16Of } from "../../pure/predictionAssistState";
import { anyCell, similarSummary } from "../../pure/predictionAssistScope.js";
import { sameClassScope } from "../../utils/assistModel";
import { ASSIST_COPY as C } from "../../data/thinkingAssistCopy";
// 棒（BaseBar）と集めたレースの表（ScopeTable）の見た目は思考アシストの CSS のまま使う（写すと規則が二重になる）
import "../race/assist/ThinkingAssist.css";

/**
 * /my のレースボード「万舟の割合（同じ級の並び・類似レース）」（race-board.md §3 `myRace.bet.manshu`）。
 * 取りと値は思考アシストの買い目レンズと同じ（useThinkingAssistData。時点は展示から決める既定、キャッシュ共有）。
 * 範囲（同じ級の並び）・全国・当地の組み方は useAssistScope・assistRoughOf と同じ。中身は BetManshuBody（中の見出しは出さない）
 */
function manshuOf(data) {
  const race = data.racecard.data;
  const { v16Off, absentKnown, today } = assistV16Of(data);
  return {
    v16Off,
    absentKnown,
    m: {
      scope: v16Off ? null : sameClassScope({ today, raceStage: race?.raceStage ?? null, scenarios: data.scenario.byKey }),
      national: anyCell(data.scenario.na.data),
      similar: v16Off ? null : similarSummary(data.similar.data?.similar),
      sim: data.similar.data?.similar ?? null,
      venueAll: anyCell(data.scenario.va.data),
      venue: race?.venue ?? null,
      classes: today?.classes ?? null,
      today,
    },
  };
}

const busy = (s) => s.status === "loading" || s.status === "idle";

// 取りの途中か（範囲キーが分かった後の scenario は、取りが始まる前の idle も待つ。「無い」の一文を一瞬出さない）
function scenariosBusy(data, today) {
  const keys = today?.scope_keys?.["1"] ?? null;
  const { nc, na } = data.scenario;
  return Boolean((keys?.NC && busy(nc)) || (keys?.NA && busy(na)) || busy(data.similar));
}

// 部品の状態（失敗・読み込み中・v16 が無い・並びが無い・描く）。類似レースの棒も同じ箱に出すので、類似レースの失敗も「無い」にせず失敗にする
function manshuState(data) {
  if (data.racecard.status === "error") return { kind: "racecard-error" };
  const { nc, na } = data.scenario;
  const failed = [data.facts, nc, na, data.similar].find((s) => s.status === "error");
  if (failed) return { kind: "error", retry: failed.retry };
  if (data.racecard.status === "loading" || busy(data.facts)) return { kind: "loading" };
  const { v16Off, absentKnown, m } = manshuOf(data);
  if (v16Off) return { kind: "off", absentKnown };
  if (scenariosBusy(data, m.today)) return { kind: "loading" };
  return !m.scope || !m.national ? { kind: "empty" } : { kind: "ok", m };
}

export default function MyRaceBetManshu({ raceId }) {
  const { t } = useTranslation();
  const st = manshuState(useThinkingAssistData(raceId));
  // 出走表の失敗。取り直しはページごと（useDatePredictions に取り直しは無い。今節の得点率の部品と同じ）
  if (st.kind === "racecard-error") return <InlineFetchError onRetry={() => window.location.reload()} />;
  if (st.kind === "error") return <InlineFetchError onRetry={st.retry} />;
  if (st.kind === "loading") return <div className="my-part-loading" aria-hidden="true" />;
  if (st.kind !== "ok") {
    const text = st.kind === "off" ? (st.absentKnown ? C.stateAbsent : C.stateNotSaved) : t("myBoard.raceBody.bet.noManshu");
    return <p className="ta-note my-bet-manshu__empty" data-testid="my-race-bet-manshu">{text}</p>;
  }
  return (
    <div className="my-bet-manshu" style={{ display: "grid", gap: "var(--spacing-2)" }} data-testid="my-race-bet-manshu">
      <BetManshuBody m={st.m} />
      {/* 万舟の割合は「荒れるか」と読まれるので、ほかの買い目の部品と同じく断りを付ける（ファン評価 P1） */}
      <p className="ta-note my-bet-manshu__disc">{t("myBoard.raceBody.bet.manshuDisclaimer")}</p>
    </div>
  );
}
