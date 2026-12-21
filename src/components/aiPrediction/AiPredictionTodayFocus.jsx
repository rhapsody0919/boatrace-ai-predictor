/**
 * /ai-prediction の「今日の注目」: AI予想タブで1着の見込みが高いレースの上位5件（承認モック 12/18）。
 * 朝に作った見込みで決め、締切の後は書き換えない。結果が出た行には着を付ける（外れた行も同じ高さで残す）。
 * 取得に失敗してもほかの節は消さない（この部品の中だけで失敗を出す）。
 */
// i18n-allow-file: /ai-prediction は ja 専用のページ
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import BoatBadge from "../race/BoatBadge";
import InlineFetchError from "../InlineFetchError";
import { getAiPicksDay, getOuterAlertEntries } from "../../services/predictionQueries5.js";
import { listPicks } from "../../pure/todayAiPicks.js";
import { focusPicks } from "../../pure/aiPredictionTodayFocus.js";
import { getNowHHMMJST, getTodayJST } from "../../utils/dateUtils";

const TOP_N = 5;
const DISCLAIMER = "結果を保証するものではありません。";

function useFocus(date) {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let alive = true;
    (async () => {
      const day = await getAiPicksDay(date, { withFinish: true });
      const rows = focusPicks(listPicks(day), day.finishAllByRace ?? new Map(), TOP_N);
      const entries = await getOuterAlertEntries(rows.map((r) => r.race_id));
      return rows.map((r) => ({ ...r, ...(entries.get(r.race_id)?.get(r.boat) ?? { name: "", grade: null }) }));
    })()
      .then((rows) => alive && setState({ status: "ok", rows }))
      .catch((error) => {
        console.error("今日の注目を読み込めませんでした:", error);
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, [date]);
  return state;
}

function FocusRow({ r, nowHHMM }) {
  const { t } = useTranslation();
  // 締切を過ぎて結果がまだ無い行は「未確定」（今日のアラートの行と同じ言い方）
  const pending = !r.finished && r.start_time !== null && r.start_time <= nowHHMM;
  return (
    <li>
      <Link to={`/race/${r.race_id}?tab=aiPrediction`} className="ai-pred__favrow" data-testid="ai-pred-focus-row">
        <b>{r.start_time ?? "—"}</b>
        <span translate="no">{t(`venues.${r.venue_code}`)} {r.race_number}R</span>
        <span className="ai-pred__favboat">
          <BoatBadge n={r.boat} size="sm" />
          <span translate="no">{r.name}</span>
          {r.grade && <small>{r.grade}</small>}
          <b>1着の見込み {r.shown}%</b>
        </span>
        {pending && <b className="ai-pred__favrank">未確定</b>}
        {r.finished && (
          <b className={r.rank === 1 ? "ai-pred__favrank ai-pred__favrank--in" : "ai-pred__favrank"}>
            {r.rank === 1 ? "✓ " : ""}{r.rank === null ? "着なし" : `${r.rank}着`}
          </b>
        )}
      </Link>
    </li>
  );
}

export default function AiPredictionTodayFocus() {
  const state = useFocus(getTodayJST());
  const nowHHMM = getNowHHMMJST();
  return (
    <section className="ai-pred__card" id="focus" data-testid="ai-pred-focus">
      <h2>今日の注目</h2>
      {state.status === "loading" && <div aria-busy="true" style={{ minHeight: "12rem" }} />}
      {state.status === "error" && <InlineFetchError message="今日の注目を読み込めませんでした" />}
      {state.status === "ok" && state.rows.length === 0 && (
        <p className="ai-pred__note">今日の予想は朝（8時ごろ）に出ます。</p>
      )}
      {state.status === "ok" && state.rows.length > 0 && (
        <>
          <p className="ai-pred__lead">
            AI予想タブで、本命（1着の見込みが最も高い艇）の見込みが高い順に、今日のレースを上位{TOP_N}件並べます。見込みは朝に作り、締切の後は書き換えません。結果が出たレースには、本命の着を付けます。
          </p>
          <ol className="ai-pred__favols ai-pred__focuslist" data-testid="ai-pred-focus-list">
            {state.rows.map((r) => <FocusRow key={r.race_id} r={r} nowHHMM={nowHHMM} />)}
          </ol>
          <p className="ai-pred__fine">
            ✓ は本命が1着だった行です。見込みの高いレースも外れることがあります。本命のこれまでの当たった割合は <a href="#picks">最近の成績</a> に出しています。舟券の買い目ではありません。全レースの見込みは <Link to="/today#ai-picks">今日のデータ</Link> で見られます。{DISCLAIMER}
          </p>
        </>
      )}
    </section>
  );
}
