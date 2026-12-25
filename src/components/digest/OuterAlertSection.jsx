/**
 * トップと /today の「外枠が絡みやすいレース」（5号艇・6号艇アラート、spec FR-1、承認モック docs/design/outer-boats-alert/mock/ の4版）。
 * この PR は今日のアラート（締切の近い順・今日の確定分）。昨日の結果と直近30日は次の PR。組み立ては src/pure/outerAlert.js。
 * 見出しと定義は 12/9 の言葉の審査（外枠＝5・6号艇、絡む＝3着以内）。公開は isOuterAlertEnabled（OUTER_ALERT_PUBLIC は false のまま）。
 * 「読みの材料」として出し、買い目・回収は出さない（依頼元 12/10、研究で回収は100%を越えなかった）。
 */
// i18n-allow-file: 新しい節は ja だけ（置き場の親が i18n.resolvedLanguage === "ja" のときだけ描く）
import { memo, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import BoatBadge from "../race/BoatBadge";
import RacerLabelBundle from "../racer/RacerLabelBundle.jsx";
import { racerLabelNote, useRacerLabelsByRow } from "../../hooks/useRacerLabelsByRow.js";
import TermHintButton from "../race/TermHintButton.jsx";
import InlineFetchError from "../InlineFetchError";
import OuterRookieCard from "./OuterRookieCard";
import TodayFold from "./TodayFold";
import { MobileFoldButton, useMobileFold } from "./MobileFold.jsx";
import { useMinWidth } from "../../hooks/useMinWidth.js";
import { getAiPicksDay, getOuterAlertDay } from "../../services/predictionQueries5.js";
import {
  alertResultLabel as resultLabel,
  judgeAlerts,
  listAlerts,
  splitByDeadline,
} from "../../pure/outerAlert.js";
import { alertPhase, isBeforeReady } from "../../pure/outerAlertPhase.js";
import { ADULT_NOTE, filterPicks, listPicks, pickLineTail, pickVerdict, PICKS_HEADING, PICKS_LEAD, PICKS_MORE_LINK, PICKS_TOP_OPEN, topBoats, venuesOf } from "../../pure/todayAiPicks.js";
import { getNowHHMMJST, getTodayJST, getYesterdayJST } from "../../utils/dateUtils";
import { trackEvent } from "../../utils/analytics.js";
import { HOME_AI_TAB_TIE } from "../../pure/homeAiTabGuide.js";
import "./OuterAlertSection.css";

const FIRST_OPEN = 6; // 同じ /today のイン崩れの一覧と同じ件数
const TOP_OPEN = 3; // トップは締切の近い3件と /today への入口（オーナー 2026-12-10「質問3は b」）
const MOBILE_PICKS_OPEN = 2; // トップのスマホの AI予想で最初に見せる件数（オーナー 2026-12-25、案A）
// 全国の全レースの3着内の割合（研究の確認の期 2024-01-01〜2025-12-02、新人の艇を除く。帯の実績と同じ期間）
const BASE_TOP3 = { 5: "38.2%", 6: "30.4%" };

// 見出しの「?」の中身。1行の短い見出しにするため、仕組みの説明はここへ移した（オーナー 12/16 案C）
const LEAD_EXPLANATION =
  "AI の見込み（朝の出走表と前日までの走から）で、5号艇・6号艇（外枠）が3着以内に入る見込みが高いレースに「5号艇アラート」「6号艇アラート」を付けます。全国の今日のレースが対象で、締切の近い順に並べています。行の右の割合は、同じくらいの見込みだった過去のレースで、その艇が実際に3着内に入った割合です。";

// /today の下にあった長い注記を「?」へ畳んだ分（注釈は「?」へ、オーナー 2026-11-30）。「舟券の買い目ではありません」は断りなので畳まず画面に残す
const DETAIL_EXPLANATION = `3着内の割合は、2024年1月〜2025年12月2日（新人の艇を除く）の記録で、同じ期間の全国の全レースでは5号艇 ${BASE_TOP3[5]}・6号艇 ${BASE_TOP3[6]}。欠場・中止になったレースは一覧と結果から外します。アラートは、5号艇・6号艇それぞれで、その艇の見込みが高い順に全国の全レースの上位約6〜7%に付きます。`;

const fmt = (n) => n.toLocaleString("ja-JP");
const pct = (hit, n) => `${Math.round((hit / n) * 100)}%`;

function useTodayAlerts() {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let alive = true;
    getOuterAlertDay(getTodayJST())
      .then(
        (day) =>
          alive &&
          setState({
            status: "ok",
            items: listAlerts(day),
            entries: day.entries,
            finish: day.finishByRace,
          }),
      )
      .catch((error) => {
        console.error("外枠が絡みやすいレースを読み込めませんでした:", error);
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

/** 1レース1行（オーナー 12/16 案C）。締切前は右に3着内の見込み%と過去の「N件中n件」、締切の後は着と事前の見込み% */
export function AlertRow({ it, entries, result = null, labels = [] }) {
  const { t } = useTranslation();
  const localize = useLocalizedPath();
  const tab = result ? "result" : "aiPrediction";
  const e = entries.get(it.race_id)?.get(it.boat);
  return (
    <li>
      <Link
        to={localize(`/race/${it.race_id}?tab=${tab}`)}
        className="outer-alert__row"
      >
        <b className="outer-alert__time">{it.start_time ?? "—"}</b>
        <span className="outer-alert__who">
          <span className="outer-alert__race" translate="no">
            {t(`venues.${it.venue_code}`)} {it.race_number}R
          </span>
          <span className="outer-alert__boat">
            <span role="img" aria-label={`${it.boat}号艇`} data-testid="outer-alert-boat">
              <BoatBadge n={it.boat} size="sm" />
            </span>
            {e && (
              <>
                <b translate="no">{e.name}</b>{" "}
                <small className="outer-alert__nw">{e.grade}</small>
              </>
            )}
          </span>
          <RacerLabelBundle labels={labels} flat />
        </span>
        {result ? (
          <span className="outer-alert__fig">
            <span className={`outer-alert__rank${result.hit ? " outer-alert__rank--hit" : ""}`} data-testid="outer-alert-result">
              {result.hit ? "✓ " : ""}
              {result.text}
            </span>
            <small>過去 {pct(it.past.hit, it.past.n)}</small>
          </span>
        ) : (
          <span className="outer-alert__fig">
            <b className="outer-alert__pct">{pct(it.past.hit, it.past.n)}</b>
            <small className="outer-alert__nw">過去の{it.boat}号艇が3着内</small>{" "}
            <small className="outer-alert__nw">
              {fmt(it.past.n)}件中{fmt(it.past.hit)}件
            </small>
          </span>
        )}
      </Link>
    </li>
  );
}

function AlertList({ items, entries, finish = null }) {
  const { labels, ready } = useRacerLabelsByRow(items, { rookie: false }); // 外枠の警報は新人の艇を除く（新人の札と食い違うので出さない）
  if (!ready) return <ol className="outer-alert__list" aria-busy="true" style={{ minHeight: `${items.length * 5}rem` }} />;
  return (
    <ol className="outer-alert__list">
      {items.map((it) => (
        <AlertRow
          key={`${it.race_id}-${it.boat}`}
          it={it}
          entries={entries}
          result={finish && resultLabel(it, finish)}
          labels={labels.get(`${it.race_id}:${it.boat}`)}
        />
      ))}
    </ol>
  );
}

/** 朝の予想の前（0:00〜）に、昨日の結果を添える。0件・取得の失敗では偽の「アラートなし」を出さない（失敗は失敗として出す） */
function YesterdayRecap() {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let alive = true;
    getOuterAlertDay(getYesterdayJST())
      .then((day) => alive && setState({ status: "ok", items: listAlerts(day), entries: day.entries, finish: day.finishByRace }))
      .catch((error) => {
        console.error("昨日のアラートの結果を読み込めませんでした:", error);
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, []);
  if (state.status === "error") return <InlineFetchError message="昨日のアラートの結果を読み込めませんでした" />;
  // 読み込みの間も高さを取る。返さないと後から入って下の断りと新人の節を押し下げる（ファン評価、CLS 0.10）
  if (state.status === "loading") return <div className="outer-alert__recap-wait" aria-busy="true" style={{ minHeight: "12rem" }} />;
  if (state.items.length === 0) return null;
  const done = judgeAlerts(state.items, state.finish);
  const [, m, d] = getYesterdayJST().split("-");
  const md = `${Number(m)}月${Number(d)}日`;
  return (
    <div data-testid="outer-alert-yesterday">
      <p className="outer-alert__count">
        <b>昨日（{md}）のアラート {state.items.length}件</b>
        <span>確定 {done.n}件中{done.hit}件が3着内（締切の遅い3件を下に）</span>
      </p>
      <AlertList items={state.items.slice(-3)} entries={state.entries} finish={state.finish} />
    </div>
  );
}

function ClosedRecap({ closed, done, entries, finish }) {
  return (
    <>
      <p className="outer-alert__count">
        <span>
          確定 {done.n}件中{done.hit}件が3着内（締切の遅い{TOP_OPEN}件を下に）
        </span>
      </p>
      <AlertList items={closed.slice(-TOP_OPEN)} entries={entries} finish={finish} />
    </>
  );
}

/** 朝の予想の前（0:00〜）。偽の「アラートなし」を出さず、昨日の結果を添える */
function NotReady({ compact }) {
  return (
    <>
      <p className="outer-alert__empty" data-testid="outer-alert-not-ready">
        今日の予想は朝（8時ごろ）に出ます。
      </p>
      <YesterdayRecap />
      {compact && <TodayLink />}
    </>
  );
}

/** 締切前がある（upcoming）か、全部の締切の後（closed）。全部の後は、トップにも今日の確定分（結果つき）を出す */
/** スマホの畳みの外に見せる「次の1件」。開くと一覧と重なるので消す */
function NextAlert({ next, entries }) {
  const { t } = useTranslation();
  return (
    <p className="outer-alert__lead">
      次は {next.start_time} <span translate="no">{t(`venues.${next.venue_code}`)} {next.race_number}R {next.boat}号艇 {entries.get(next.race_id)?.get(next.boat)?.name}</span>
    </p>
  );
}

function AlertBody({ phase, items, open, closed, openByBoat, done, entries, finish, compact, fold }) {
  return (
    <>
      <p className="outer-alert__count">
        <b>アラート {items.length}件</b>
        <span>
          {open.length > 0
            ? `うち締切前 ${open.length}件（5号艇 ${openByBoat[5]}・6号艇 ${openByBoat[6]}）`
            : "今日の分はすべて締切を過ぎました"}
        </span>
      </p>
      {!fold.open && open.length > 0 && <NextAlert next={open[0]} entries={entries} />}
      <div id={fold.id} hidden={!fold.open}>
        {phase === "upcoming" && <AlertList items={open.slice(0, compact ? TOP_OPEN : FIRST_OPEN)} entries={entries} />}
        {phase === "closed" && compact && <ClosedRecap {...{ closed, done, entries, finish }} />}
      </div>
      <MobileFoldButton fold={fold} name="外枠が絡みやすいレース" label={phase === "closed" ? "結果を見る" : "レースを見る"} />
      {compact && <TodayLink />}
      {!compact && open.length > FIRST_OPEN && (
        <TodayFold minWidth={1200} className="outer-alert__fold" label={`締切前の残り ${open.length - FIRST_OPEN}件`} ariaLabel="締切前の残りのアラート">
          <AlertList items={open.slice(FIRST_OPEN)} entries={entries} />
        </TodayFold>
      )}
      {!compact && closed.length > 0 && (
        <details className="outer-alert__fold outer-alert__fold--done" open={open.length === 0}>
          <summary>
            <span className="outer-alert__sec">今日の確定分</span>
            <span className="outer-alert__done">
              締切を過ぎた{closed.length}件のうち、確定 {done.n}件中
              {done.hit}件が3着内（全件を開く）
            </span>
          </summary>
          <AlertList items={closed} entries={entries} finish={finish} />
        </details>
      )}
    </>
  );
}

function TodayCard({ items, entries, finish, compact, mobile = false }) {
  const fold = useMobileFold(mobile);
  const nowHHMM = getNowHHMMJST();
  const split = splitByDeadline(items, nowHHMM);
  const done = judgeAlerts(split.closed, finish);
  const phase = alertPhase({ count: items.length, openCount: split.open.length, nowHHMM });
  return (
    <section className="outer-alert__card" data-testid="outer-alert-today">
      <h2>
        外枠が絡みやすいレース <TermHintButton termKey="outerAlertLead" explanation={`${!compact && items.length > 0 ? `${LEAD_EXPLANATION}${DETAIL_EXPLANATION}` : LEAD_EXPLANATION}${racerLabelNote()}`} />
      </h2>
      {(phase === "upcoming" || phase === "closed") && <p className="outer-alert__note">{HOME_AI_TAB_TIE.outer}</p>}
      {phase === "notReady" && <NotReady compact={compact} />}
      {phase === "none" && (
        <p className="outer-alert__empty">
          今日はアラートのレースがありません（全国の全レースを見て、基準を超えた艇がいませんでした）。
        </p>
      )}
      {(phase === "upcoming" || phase === "closed") && (
        <AlertBody {...{ phase, items, ...split, done, entries, finish, compact, fold }} />
      )}
      <p className="outer-alert__notbuy">
        3着内に入りやすいかの目安で、舟券の買い目ではありません。
        {` 全国の全レースの3着内は5号艇 ${BASE_TOP3[5]}・6号艇 ${BASE_TOP3[6]}。`}
      </p>
    </section>
  );
}

/** /my の今日のボードの部品: 今日のアラートの1枚だけ（AI予想の節・新人・断りは別の部品か板の側。MyTodayAi.jsx が包む） */
export function OuterAlertTodayPart() {
  const data = useTodayAlerts();
  if (data.status === "loading") return <div className="my-part-loading" aria-hidden="true" />;
  if (data.status === "error") return <InlineFetchError message="外枠が絡みやすいレースを読み込めませんでした" />;
  return (
    <div className="outer-alert">
      <TodayCard items={data.items} entries={data.entries} finish={data.finish} compact={false} />
    </div>
  );
}

/** 外枠・新人の2枚で断りを1つにする（同じ文が2枚の下に並んでいた）。2枚の取得が失敗・読み込み中でも出す */
function Disclaimer() {
  return (
    <p className="outer-alert__disc" data-testid="outer-alert-disc">
      外枠・新人の2つの節の数字は過去の記録で、今日の結果を保証するものではありません。{ADULT_NOTE}
    </p>
  );
}

function TodayLink() {
  const localize = useLocalizedPath();
  return (
    <Link to={localize("/today#outer-alert")} className="outer-alert__more">
      全件と今日の確定分は「今日のデータ」へ ›
    </Link>
  );
}

// 今日の AI予想（承認モック版14、オーナー 2026-12-10）。最初は締切の近い3レースと「残りを見る」（トップも /today も）
const PICKS_EXPLANATION =
  "朝の出走表と前日までの走から、艇ごとに「1着になる見込み」を計算したものです。艇番の順に並べ、いちばん高い艇を枠で囲んでいます。レースを押すと、2着以内・3着以内の見込みなどを見られます。毎朝1回作り、締切の後は書き換えません。";

function usePicksDay() {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let alive = true;
    getAiPicksDay(getTodayJST())
      .then((day) => alive && setState({ status: "ok", items: listPicks(day) }))
      .catch((error) => { console.error("今日の AI予想を読み込めませんでした:", error); if (alive) setState({ status: "error" }); });
    return () => { alive = false; };
  }, []);
  return state;
}

// 畳んだ行（hidden）は1行の文だけ（DOM の大きさと絞りの INP のため。#5374 の計測）。開く（見える）とチップに置き換わる。
// memo: 絞りで見え方が変わらない行は描き直さない。Link は同じ位置・同じ種類で保ち、開いてもフォーカスと key を失わない
const PickRow = memo(function PickRow({ it, hidden = false }) {
  const { t } = useTranslation();
  const localize = useLocalizedPath();
  const top = hidden ? [] : topBoats(it);
  return (
    <li hidden={hidden}>
      <Link to={localize(`/race/${it.race_id}?tab=aiPrediction`)} className="ai-picks__row" data-testid="ai-picks-row">
        {hidden ? (
          <>
            {it.start_time ?? "—"} <span translate="no">{t(`venues.${it.venue_code}`)}</span> {pickLineTail(it)}
          </>
        ) : (
          <>
            <span className="ai-picks__head">
              <b className="ai-picks__time">{it.start_time ?? "—"}</b>
              <span translate="no">{t(`venues.${it.venue_code}`)} {it.race_number}R</span>
            </span>
            <span className="ai-picks__verdict">{pickVerdict(it)}</span>
            <span className="ai-picks__cells">
              {it.pcts.map((pc, i) => (
                <span
                  key={i}
                  className={`ai-picks__cell${top.length === 1 && top[0] === i + 1 ? " ai-picks__cell--fav" : ""}`}
                  role="img"
                  aria-label={`${i + 1}号艇 1着の見込み ${it.shown[i]}%${top.length === 1 && top[0] === i + 1 ? "（いちばん高い）" : ""}`}
                >
                  <BoatBadge n={i + 1} size="sm" />
                  <b>{it.shown[i]}<small>%</small></b>
                  <span className="ai-picks__track"><i style={{ width: `${Math.min(100, pc)}%` }} /></span>
                </span>
              ))}
            </span>
          </>
        )}
      </Link>
    </li>
  );
});

/** 絞り・一覧・「残りを見る」（状態はここ）。items は1件以上 */
function PicksList({ items, nowHHMM, allInDom, first }) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState(null);
  const [venue, setVenue] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const openCount = filterPicks(items, { onlyOpen: true, venue: null, nowHHMM }).length;
  const onlyOpen = chosen ?? openCount > 0; // 全部の締切の後は、初めから「全部」で開く
  const shown = filterPicks(items, { onlyOpen, venue, nowHHMM });
  const visible = expanded ? shown : shown.slice(0, first);
  const visibleIds = new Set(visible.map((it) => it.race_id));
  // トップのスマホで見せない3件目も DOM に置く（リンクを減らさない）
  const inDom = allInDom ? items : shown.slice(0, Math.max(visible.length, PICKS_TOP_OPEN));
  const pick = (set, v) => { set(v); setExpanded(false); };
  return (
    <>
      <p className="outer-alert__lead">{PICKS_LEAD}</p>
      <div className="ai-picks__bar">
        <div role="group" aria-label="表示するレース">
          <button type="button" aria-pressed={onlyOpen} onClick={() => pick(setChosen, true)}>締切前 {openCount}R</button>
          <button type="button" aria-pressed={!onlyOpen} onClick={() => pick(setChosen, false)}>全部 {items.length}R</button>
        </div>
        <select aria-label="会場で絞る" value={venue ?? ""} onChange={(e) => pick(setVenue, e.target.value === "" ? null : Number(e.target.value))}>
          <option value="">場で絞る</option>
          {venuesOf(items).map((v) => <option key={v} value={v}>{t(`venues.${v}`)}</option>)}
        </select>
      </div>
      {shown.length === 0 && <p className="outer-alert__empty">この条件のレースはありません。</p>}
      {/* 全レースを DOM に作り、見せない行は hidden で畳む（生の HTML の本文と同じ全件を /today の画面にも置く。docs/design/raw-html-body/design.md §12.1）。トップ（compact）は今のまま */}
      <ol className="ai-picks__list" hidden={shown.length === 0}>{inDom.map((it) => <PickRow key={it.race_id} it={it} hidden={!visibleIds.has(it.race_id)} />)}</ol>
      {shown.length > visible.length && <button type="button" className="outer-alert__more ai-picks__expand" onClick={() => setExpanded(true)}>{onlyOpen ? "締切前の" : ""}残り {shown.length - visible.length}R を見る</button>}
    </>
  );
}

function TodayAiPicks({ data, compact, mobile }) {
  const { t } = useTranslation();
  const localize = useLocalizedPath();
  const nowHHMM = getNowHHMMJST();
  const items = data.status === "ok" ? data.items : []; // 失敗は失敗として出し、偽の「予想なし」にしない
  return (
    <section className="outer-alert__card ai-picks" data-testid="ai-picks" id="ai-picks">
      <h2>
        {PICKS_HEADING} <TermHintButton termKey="aiPicksLead" explanation={PICKS_EXPLANATION} />
      </h2>
      {data.status === "error" && <InlineFetchError message="今日の AI予想を読み込めませんでした" />}
      {data.status === "loading" && <div aria-busy="true" className="ai-picks__wait" />}
      {data.status === "ok" && items.length === 0 && (
        <p className="outer-alert__empty" data-testid="ai-picks-empty">{isBeforeReady(nowHHMM) ? "今日の予想は朝（8時ごろ）に出ます。" : "今日の AI予想が出ているレースはありません。"}</p>
      )}
      {items.length > 0 && <PicksList items={items} nowHHMM={nowHHMM} allInDom={!compact} first={mobile ? MOBILE_PICKS_OPEN : PICKS_TOP_OPEN} />}
      {data.status !== "loading" && (
        <p className="outer-alert__note ai-picks__note" data-testid="ai-picks-disc">
          {t("home.disclaimer")}。{" "}
          {/* 入口の計測（spec §8）。字は rawBody と同じ PICKS_MORE_LINK。トップ（compact）は link_source=top_picks（HomeAiIntro の top と分ける）、/today は today */}
          <Link to={localize("/ai-prediction")} onClick={() => trackEvent("ai_page_entry_click", { link_source: compact ? "top_picks" : "today" })}>{PICKS_MORE_LINK}</Link>
        </p>
      )}
    </section>
  );
}

/** compact: トップ用（締切の近い3件と /today への入口）。/today は全件 */
export default function OuterAlertSection({ compact = false }) {
  const data = useTodayAlerts();
  const picks = usePicksDay();
  const wide = useMinWidth(1200);
  const mobile = compact && !wide; // 畳むのはトップのスマホだけ
  // 2枚（アラート・新人）と断りは、AI予想の取得が済んでから出す。先に出すと、後から入るAI予想の節に押し下げられる（トップの CLS）
  const settled = picks.status !== "loading" && data.status !== "loading";
  return (
    // トップ（compact）は2枚とも読み込みの後に入るので、枠に画面の高さを先に取り、下の会場の一覧を初めから画面の外に置く（CLS）
    <div className={compact ? "outer-alert outer-alert--top" : "outer-alert"} id="outer-alert">
      <TodayAiPicks data={picks} compact={compact} mobile={mobile} />
      {picks.status !== "loading" && data.status === "error" && (
        <InlineFetchError message="外枠が絡みやすいレースを読み込めませんでした" />
      )}
      {picks.status !== "loading" && data.status === "ok" && (
        <TodayCard
          items={data.items}
          entries={data.entries}
          finish={data.finish}
          compact={compact}
          mobile={mobile}
        />
      )}
      {/* 新人の節はアラートの取得が済んでから出す。先に出すと、後から上に入るアラートの節に押し下げられる（夜のトップの CLS 0.10、2026-12-13） */}
      {settled && <OuterRookieCard compact={compact} mobile={mobile} />}
      {/* 断りはアラートの取得が済んでから出す（先に出すと、後から上に入る2枚に押し下げられる） */}
      {settled && <Disclaimer />}
    </div>
  );
}
