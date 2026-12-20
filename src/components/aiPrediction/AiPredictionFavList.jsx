/**
 * /ai-prediction の「昨日の本命の着順（全レース）」。昨日のまとめの数字の裏を、1レースずつ見せる（承認モック 12/18 の「昨日の結果（全件）」）。
 * 本命＝AI予想タブで1着の見込みが最も高い艇。3着以内に入った行も入らなかった行も同じ高さで、結果が確定した全レースを並べる。折りたたみ（閉じていても文は DOM にある）。
 * 行は /race/<id> の結果へ。取得に失敗してもまとめと一覧は消さない（この部品の中だけで失敗を出す）。
 */
// i18n-allow-file: /ai-prediction は ja 専用のページ
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import BoatBadge from "../race/BoatBadge";
import InlineFetchError from "../InlineFetchError";
import { getAiPicksDay } from "../../services/predictionQueries5.js";
import { listPicks } from "../../pure/todayAiPicks.js";
import { favRows, rankTally } from "../../pure/aiPredictionFavList.js";

function useFavDay(date) {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let alive = true;
    getAiPicksDay(date, { withFinish: true })
      .then((day) => alive && setState({ status: "ok", rows: favRows(listPicks(day), day.finishByRace, day.entries) }))
      .catch((error) => {
        console.error("昨日の本命の着順を読み込めませんでした:", error);
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, [date]);
  return state;
}

const rankText = (r) => (r.rank === null ? "着なし" : `${r.rank}着`);

function FavRow({ r }) {
  const { t } = useTranslation();
  return (
    <li>
      <Link to={`/race/${r.race_id}?tab=result`} className="ai-pred__favrow" data-testid="ai-pred-fav-row">
        <b>{r.start_time ?? "—"}</b>
        <span translate="no">{t(`venues.${r.venue_code}`)} {r.race_number}R</span>
        <span className="ai-pred__favboat">
          <BoatBadge n={r.boat} size="sm" />
          <span translate="no">{r.name}</span>
          {r.grade && <small>{r.grade}</small>}
          <small>1着の見込み {r.shown}%</small>
        </span>
        <b className={r.rank === 1 ? "ai-pred__favrank ai-pred__favrank--in" : "ai-pred__favrank"}>
          {r.rank === 1 ? "✓ " : ""}{rankText(r)}
        </b>
      </Link>
    </li>
  );
}

export default function AiPredictionFavList({ date }) {
  const state = useFavDay(date);
  if (state.status === "loading") return <div aria-busy="true" style={{ minHeight: "3rem" }} />;
  if (state.status === "error") return <InlineFetchError message="昨日の本命の着順を読み込めませんでした" />;
  if (state.rows.length === 0) return null;
  const tally = rankTally(state.rows);
  return (
    <details className="ai-pred__favlist" data-testid="ai-pred-fav">
      <summary>本命の着順を全{state.rows.length}レース見る</summary>
      <p className="ai-pred__fine" data-testid="ai-pred-fav-tally">
        本命の着順は、1着 {tally[1]}レース・2着 {tally[2]}レース・3着 {tally[3]}レース・4着以下 {tally.rest}レース（3着以内は合わせて {tally[1] + tally[2] + tally[3]}レース）。
        結果が確定したレースだけを、締切の早い順に並べています。1着だった行もそうでない行も、同じ高さです。
      </p>
      <p className="ai-pred__fine">✓ は本命が1着だったレースです（上のまとめの「1着」と同じ基準）。1着の見込みは、レース前の朝に出した AI予想の値です。</p>
      <ol className="ai-pred__favols">{state.rows.map((r) => <FavRow key={r.race_id} r={r} />)}</ol>
      <p className="ai-pred__fine">上のまとめと同じく、返還のあったレースと3着までの順位が揃わないレースは除いています。朝の集計より後に結果が確定したレースがあると、件数が少し違うことがあります。この見込みは結果を保証するものではありません。</p>
    </details>
  );
}
