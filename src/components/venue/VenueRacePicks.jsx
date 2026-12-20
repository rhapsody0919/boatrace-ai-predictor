// 会場ページの各レースの「AI の1着の見込み」（艇番の順の6マス）。承認: docs/design/venue-ai-picks/mock/（オーナー 2026-12-20）。
// 形・材料・丸めは トップと /today の「今日の AI予想」（src/pure/todayAiPicks.js）と同じ。出す位置は出走表の下。
// 終わったレースにも朝の見込みを残す（枠・太字は付けない＝当たり外れの印にしない）。精度・回収率・的中率は言わない。
// 中止・欠場・見込みが無いレースは何も出さない。ボット向け HTML には載せない（オーナー 2026-12-20）
// i18n-allow-file: 新しい節は ja だけ（言語版の会場ページでは出さない。AGENTS.md「新しいページは ja 専用」）
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import BoatBadge from "../race/BoatBadge";
import TermHintButton from "../race/TermHintButton";
import InlineFetchError from "../InlineFetchError";
import { getAiPicksDay } from "../../services/predictionQueries5.js";
import { listPicks } from "../../pure/todayAiPicks.js";
import "./VenueRacePicks.css";

const EXPLANATION =
  "朝の出走表と前日までの走から、艇ごとに「1着になる見込み」を計算したものです。艇番の順に並べ、いちばん高い艇を枠で囲んでいます（終わったレースは枠なし）。押すと、2着以内・3着以内の見込みなどを見られます。毎朝1回作り、締切の後は書き換えません。結果を保証するものではありません。舟券の投票は、日本国内に住む20歳以上の方だけができます。";
const NOTE = "AI の見込みで、結果を保証するものではありません。舟券の投票は、日本国内に住む20歳以上の方だけができます。";
const CACHE_MS = 5 * 60 * 1000;

// 同じ日の取得は、1ページの12レースで1回だけ。5分で捨てる（取得に失敗した分はすぐ捨てて次で取り直す）
const dayCache = new Map();
function loadDay(date) {
  const hit = dayCache.get(date);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise;
  const promise = getAiPicksDay(date).then((day) => new Map(listPicks(day).map((it) => [it.race_id, it])));
  dayCache.set(date, { at: Date.now(), promise });
  promise.catch(() => dayCache.delete(date));
  return promise;
}

// 断りの1行は、その会場でいちばん若い見込みつきのレース（最初に出るパネル）にだけ置く。race_id は「日付-場-R」で、同じ会場は先頭13文字が同じ
function firstOfVenue(byRace, raceId) {
  const prefix = raceId.slice(0, 13);
  return [...byRace.keys()].filter((id) => id.startsWith(prefix)).sort()[0];
}

function usePick(raceId) {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let alive = true;
    loadDay(raceId.slice(0, 10))
      .then((byRace) => alive && setState({ status: "ok", pick: byRace.get(raceId) ?? null, isFirst: firstOfVenue(byRace, raceId) === raceId }))
      .catch((error) => {
        console.error("AI の1着の見込みを読み込めませんでした:", error);
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, [raceId]);
  return state;
}

function Cells({ it, finished }) {
  return (
    <span className="venue-picks__cells">
      {it.pcts.map((pc, i) => {
        const fav = !finished && it.fav === i + 1;
        return (
          <span
            key={i}
            className={`venue-picks__cell${fav ? " venue-picks__cell--fav" : ""}${it.shown[i].includes(".") ? " venue-picks__cell--dec" : ""}`}
            role="img"
            aria-label={`${i + 1}号艇 1着の見込み ${it.shown[i]}%${fav ? "（いちばん高い）" : ""}`}
          >
            <BoatBadge n={i + 1} size="sm" />
            <b>
              {it.shown[i]}
              <small>%</small>
            </b>
            <span className="venue-picks__track">
              <i style={{ width: `${Math.min(100, pc)}%` }} />
            </span>
          </span>
        );
      })}
    </span>
  );
}

// finished: 結果が出たレース
function JaVenueRacePicks({ raceId, raceHref, finished }) {
  const state = usePick(raceId);
  const href = `${raceHref}?tab=aiPrediction`; // raceHref は言語の接頭辞つき（VenueRaceBlock が localize 済み）
  if (state.status === "ok" && !state.pick) return null;
  return (
    <section className="venue-picks" data-testid="venue-race-picks" aria-label="AI の1着の見込み">
      {state.status === "loading" && <div className="venue-picks__loading" aria-busy="true" />}
      {state.status === "error" && <InlineFetchError message="AI の1着の見込みを読み込めませんでした" />}
      {state.status === "ok" && (
        <>
          <div className="venue-picks__head">
            <b>AI の1着の見込み</b>
            <TermHintButton termKey="venueRacePicks" explanation={EXPLANATION} />
            <Link to={href} className="venue-picks__go" aria-label="AI予想タブで詳しく見る" data-testid="venue-race-picks-go">
              ›
            </Link>
          </div>
          <Link to={href} className="venue-picks__link" data-testid="venue-race-picks-link">
            <Cells it={state.pick} finished={finished} />
          </Link>
          {state.isFirst && (
            <p className="venue-picks__note" data-testid="venue-race-picks-note">
              {NOTE}
            </p>
          )}
        </>
      )}
    </section>
  );
}

export default function VenueRacePicks(props) {
  const { i18n } = useTranslation();
  return i18n.resolvedLanguage === "ja" ? <JaVenueRacePicks {...props} /> : null;
}
