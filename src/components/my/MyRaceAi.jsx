// i18n-allow-file: AI予想の節は ja だけ（元の画面と同じ。登録の PR が ja 以外では足す板に出さない）
import { useEffect, useState } from "react";
import InlineFetchError from "../InlineFetchError";
import OuterAlertBadgeCard from "../race/OuterAlertBadgeCard";
import { FinishRows, FirstSecond } from "../race/OuterAlertPredictionCards";
import { alertBoatsOf } from "../../pure/outerAlertBands.js";
import { parseRaceId } from "../../pure/raceId.js";
import { getPredictions } from "../../services/predictionQueries2.js";
import { getOuterAlertRace } from "../../services/predictionQueries5.js";
import "../race/OuterAlertPredictionCards.css";
import "./MyAi.css";

const DISC =
  "AI の見込みで、舟券の買い目ではありません。結果を保証するものではありません。舟券の投票は、日本国内に住む20歳以上の方だけができます。";

/**
 * /my のレースボードの AI予想の部品（my-candidates §4 D5・D6・D8。種類ごとに別の部品で、既定の並びには入れない）。
 * 値は元の画面（AI予想タブ）と同じ outer_alert_predictions の1行で、新しく推定しない。名前・級は、その日の予測（light）から引く。
 * 見出しは部品の枠が持つので中の見出しは隠す。断りは部品ごとに添える
 */

/** そのレースの AI の見込みの1行（AI予想タブと同じ取り。行が無いレースは row: null） */
function useRaceRow(raceId) {
  const [state, setState] = useState({ raceId: null, status: "loading", row: null });
  useEffect(() => {
    let alive = true;
    getOuterAlertRace(raceId).then(
      (row) => alive && setState({ raceId, status: "ok", row }),
      (error) => {
        console.error("AI予想の見込みを読み込めませんでした:", error);
        if (alive) setState({ raceId, status: "error", row: null });
      },
    );
    return () => {
      alive = false;
    };
  }, [raceId]);
  return state.raceId === raceId ? state : { status: "loading", row: null };
}

/** そのレースの6艇（艇番・名前・級）。レースの札と同じ鍵のキャッシュ（getPredictions の light） */
function usePlayers(raceId) {
  const [state, setState] = useState({ raceId: null, status: "loading", players: [] });
  useEffect(() => {
    let alive = true;
    getPredictions(parseRaceId(raceId)?.date, { light: true }).then(
      (data) => {
        if (!alive) return;
        if (data?.fetchFailed) return setState({ raceId, status: "failed", players: [] });
        const race = (data?.races ?? []).find((r) => r.raceId === raceId);
        setState({ raceId, status: "ready", players: race?.players ?? [] });
      },
      (error) => {
        console.error("AI予想の部品の選手の取得に失敗:", error);
        if (alive) setState({ raceId, status: "failed", players: [] });
      },
    );
    return () => {
      alive = false;
    };
  }, [raceId]);
  return state.raceId === raceId ? state : { status: "loading", players: [] };
}

/** 行（AI の見込み）と6艇がそろったとき render(row, players) を呼ぶ。行が無いレース（朝の生成の前）は一言 */
function Frame({ raceId, testId, render, disc = true }) {
  const rowState = useRaceRow(raceId);
  const players = usePlayers(raceId);
  if (rowState.status === "error" || players.status === "failed") return <InlineFetchError onRetry={() => window.location.reload()} />;
  if (rowState.status === "loading" || players.status === "loading") return <div className="my-part-loading" aria-hidden="true" />;
  return (
    <div className="my-ai" data-testid={testId}>
      {rowState.row ? render(rowState.row, players.players) : <p className="my-ai__note">このレースの AI予想は、まだ出ていません（朝の出走表の取り込みの後に出ます）。</p>}
      {disc && <p className="my-ai__disc">{DISC}</p>}
    </div>
  );
}

/** D5: 着順の見込み（6艇の1着・2着以内・3着以内） */
export function MyRaceAiFinishPart({ raceId }) {
  return <Frame raceId={raceId} testId="my-race-ai-finish" render={(row, players) => <div className="oapc"><FinishRows raceId={raceId} row={row} players={players} /></div>} />;
}

/** D6: 1着・2着の見込み（横が1着・縦が2着の6×6） */
export function MyRaceAiFirstSecondPart({ raceId }) {
  return <Frame raceId={raceId} testId="my-race-ai-first-second" render={(row) => <div className="oapc"><FirstSecond p={row.p_trifecta} res={null} /></div>} />;
}

/** D8: このレースの5号艇・6号艇アラート（同じくらいの見込みだった過去の n件中m件）。アラートが無いレースは一言 */
export function MyRaceAiAlertPart({ raceId }) {
  return (
    <Frame
      raceId={raceId}
      testId="my-race-ai-alert"
      disc={false} /* アラートの札が自分の断り（結果を保証しない・20歳以上）を持つ */
      render={(row, players) =>
        alertBoatsOf(row).length === 0 ? <p className="my-ai__note">このレースに5号艇・6号艇のアラートはありません。</p> : <OuterAlertBadgeCard row={row} players={players} />
      }
    />
  );
}
