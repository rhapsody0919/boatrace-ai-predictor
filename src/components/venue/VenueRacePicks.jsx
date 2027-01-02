// 会場ページの各レースの「AI の1着の見込み」（艇番の順の6マス）。承認: docs/design/venue-ai-picks/mock/（オーナー 2026-12-20）。
// 形・材料・丸めは トップと /today の「今日の AI予想」（src/pure/todayAiPicks.js）と同じ。出す位置は出走表の下。
// 終わったレースにも朝の見込みを残す（枠・太字は付けない＝当たり外れの印にしない）。精度・回収率・的中率は言わない。
// 中止・欠場・見込みが無いレースは、画面より下なら何も出さない。画面の中か上なら高さを保って1文を出す（縮むと CLS になる）。
// 会場の最初の HTML には実際の値を出すと決まった（オーナー 2026-12-21、docs/design/raw-html-body/design.md の0章・§12.1）。値が無いサーバーの描画では、仮の数字と読み込みの文を出さず高さだけ取る
// i18n-allow-file: 新しい節は ja だけ（言語版の会場ページでは出さない。AGENTS.md「新しいページは ja 専用」）
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useHydrated } from "../../hooks/useHydrated";
import BoatBadge from "../race/BoatBadge";
import TermHintButton from "../race/TermHintButton";
import InlineFetchError from "../InlineFetchError";
import { getAiPicksDay } from "../../services/predictionQueries5.js";
import { venuePicksOf } from "../../pure/todayAiPicks.js";
import { useHydrationSeed } from "../../hooks/useHydrationSeed.js";
import "./VenueRacePicks.css";

const EXPLANATION =
  "朝の出走表と前日までの走から、艇ごとに「1着になる見込み」を計算したものです。艇番の順に並べ、いちばん高い艇を枠で囲んでいます（終わったレースは枠なし）。押すと、2着以内・3着以内の見込みなどを見られます。毎朝1回作り、締切の後は書き換えません。結果を保証するものではありません。舟券の投票は、日本国内に住む20歳以上の方だけができます。";
const NOTE = "AI の見込みで、結果を保証するものではありません。舟券の投票は、日本国内に住む20歳以上の方だけができます。";
const NONE_TEXT = "このレースの AI の1着の見込みは出ていません。";
const ABSENT_TEXT = "欠場の艇がいるため、AI の1着の見込みは出していません。";
const CACHE_MS = 5 * 60 * 1000;

const indexPicks = ({ items, absent }) => ({ byRace: new Map(items.map((it) => [it.race_id, it])), absent: new Set(absent) });

// 同じ会場の同じ日の取得は、1ページの12レースで1回だけ。5分で捨てる（取得に失敗した分はすぐ捨てて次で取り直す）
const venueCache = new Map();
function loadVenueDay(prefix) {
  const hit = venueCache.get(prefix);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise;
  const promise = getAiPicksDay(prefix.slice(0, 10), { venueCode: Number(prefix.slice(11)) }).then((day) => {
    // 欠場を読めなかった時の値は残さず、次で取り直す
    if (day.absentFailed) venueCache.delete(prefix);
    return indexPicks(venuePicksOf(day));
  });
  venueCache.set(prefix, { at: Date.now(), promise });
  promise.catch(() => venueCache.delete(prefix));
  return promise;
}

// 断りの1行は、その会場でいちばん若い見込みつきのレース（最初に出るパネル）にだけ置く。race_id は「日付-場-R」で、同じ会場は先頭13文字が同じ
function firstOfVenue(byRace, raceId) {
  const prefix = raceId.slice(0, 13);
  return [...byRace.keys()].filter((id) => id.startsWith(prefix)).sort()[0];
}

// 見込みの無いレースの欄は、読み終えた時に画面の中か上にあれば高さを保つ（keep）。画面より下なら消す。欠場で出さないレースは理由を読めるように残す
const pickState = ({ byRace, absent }, raceId, keepEmpty) => {
  const pick = byRace.get(raceId) ?? null;
  const gone = absent.has(raceId);
  return { status: "ok", pick, keep: !pick && (gone || keepEmpty()), gone, isFirst: firstOfVenue(byRace, raceId) === raceId };
};

function usePick(raceId, boxRef) {
  const seeded = useHydrationSeed()?.picks;
  // 種のある HTML では、見込みの無いレースの欄も高さを残す（画面より下かは、サーバーには分からない）
  const [state, setState] = useState(() => (seeded ? pickState(indexPicks(seeded), raceId, () => true) : { status: "loading" }));
  useEffect(() => {
    let alive = true;
    loadVenueDay(raceId.slice(0, 13))
      .then((day) => {
        if (alive) setState(pickState(day, raceId, () => boxRef.current?.getBoundingClientRect().top < window.innerHeight));
      })
      .catch((error) => {
        console.error("AI の1着の見込みを読み込めませんでした:", error);
        // 種で出した値は消さない（読めた値がある欄を失敗の表示にしない）
        if (alive) setState((prev) => (prev.status === "ok" ? prev : { status: "error" }));
      });
    return () => {
      alive = false;
    };
  }, [raceId, boxRef]);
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

// 欄の中身。ghost は高さを取るためだけの見えない写し（試験の印は付けない）
function Body({ it, href, finished, isFirst, ghost = false }) {
  const testId = (id) => (ghost ? undefined : id);
  return (
    <>
      <div className="venue-picks__head">
        <b>AI の1着の見込み</b>
        <TermHintButton termKey="venueRacePicks" explanation={EXPLANATION} />
        <Link to={href} className="venue-picks__go" aria-label="AI予想タブで詳しく見る" data-testid={testId("venue-race-picks-go")}>
          ›
        </Link>
      </div>
      <Link to={href} className="venue-picks__link" data-testid={testId("venue-race-picks-link")}>
        <Cells it={it} finished={finished} />
      </Link>
      {isFirst && (
        <p className="venue-picks__note" data-testid={testId("venue-race-picks-note")}>
          {NOTE}
        </p>
      )}
    </>
  );
}

const GHOST = { pcts: [17, 17, 17, 17, 16, 16], shown: ["17", "17", "17", "17", "16", "16"], fav: 1 };
// サーバーと hydrate の1回目の写し。字だけを読む機械に仮の数字が数字として読めないよう、値は空にする
const BLANK = { ...GHOST, shown: ["", "", "", "", "", ""] };
const SAME_CELL = { gridArea: "1 / 1" };

// 見込みが着いた後の欄と同じ高さの枠。見えない写しを敷き、その上に文を置く（高さを画面の幅ごとの数で持たない）。
// 断りが付くのは会場でいちばん若い見込みのレースで、読み込み中は分からないので 1R と見なす
function Frame({ href, isFirst, busy = false, children }) {
  const hydrated = useHydrated();
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)" }} aria-busy={busy || undefined}>
      <div style={{ ...SAME_CELL, visibility: "hidden" }} aria-hidden="true">
        <Body it={hydrated ? GHOST : BLANK} href={href} finished isFirst={isFirst} ghost />
      </div>
      {children && <div style={{ ...SAME_CELL, alignSelf: "center", textAlign: "center" }}>{children}</div>}
    </div>
  );
}

// finished: 結果が出たレース
function JaVenueRacePicks({ raceId, raceHref, finished }) {
  const boxRef = useRef(null);
  const state = usePick(raceId, boxRef);
  const hydrated = useHydrated();
  const href = `${raceHref}?tab=aiPrediction`; // raceHref は言語の接頭辞つき（VenueRaceBlock が localize 済み）
  const none = state.status === "ok" && !state.pick;
  if (none && !state.keep) return null;
  const isFirstRace = raceId.endsWith("-01");
  return (
    <section ref={boxRef} className="venue-picks" data-testid={none ? "venue-race-picks-none" : "venue-race-picks"} aria-label="AI の1着の見込み">
      {state.status === "loading" && (
        <Frame href={href} isFirst={isFirstRace} busy>
          {hydrated && <p className="venue-picks__note">AI の1着の見込みを読み込み中…</p>}
        </Frame>
      )}
      {state.status === "error" && (
        <Frame href={href} isFirst={isFirstRace}>
          <InlineFetchError message="AI の1着の見込みを読み込めませんでした" />
        </Frame>
      )}
      {none && (
        <Frame href={href} isFirst={isFirstRace}>
          <p className="venue-picks__note">{state.gone ? ABSENT_TEXT : NONE_TEXT}</p>
        </Frame>
      )}
      {state.status === "ok" && state.pick && <Body it={state.pick} href={href} finished={finished} isFirst={state.isFirst} />}
    </section>
  );
}

export default function VenueRacePicks(props) {
  const { i18n } = useTranslation();
  return i18n.resolvedLanguage === "ja" ? <JaVenueRacePicks {...props} /> : null;
}
