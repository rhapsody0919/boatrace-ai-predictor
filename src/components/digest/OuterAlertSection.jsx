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
import { racerLabelNote } from "../../hooks/useRacerLabelsByRow.js";
import TermHintButton from "../race/TermHintButton.jsx";
import { ValueTag } from "../race/OuterAlertMarks.jsx";
import "../race/OuterAlertMarks.css";
import { AlertList, AlertRow } from "./OuterAlertRows.jsx";
import InlineFetchError from "../InlineFetchError";
import OuterRookieCard from "./OuterRookieCard";
import TodayFold from "./TodayFold";
import MobileFold from "./MobileFold.jsx";
import { useMobileFold, usePicksDay, useTodayAlerts } from "../../hooks/useAiSectionData.js";
import { useMinWidth } from "../../hooks/useMinWidth.js";
import { useLiveDayAlerts } from "../../hooks/useLiveDayAlerts.js";
import { alertKey } from "../../pure/outerAlertLiveDay.js";
import { say } from "../../pure/exhibitionStoryJa.js";
import { liveRecordRows } from "../../pure/exhibitionStory.js";
import { LIVE_ALERT_BASE, liveRecordOf } from "../../pure/outerAlertLiveView.js";
import DatedText from "../race/DatedText.jsx";
import { isOuterAlertLiveEnabled } from "../../config/featureFlags";
import { getOuterAlertDay } from "../../services/predictionQueries5.js";
import {
  judgeAlerts,
  listAlerts,
  splitByDeadline,
  PAST_LABEL,
  pct,
} from "../../pure/outerAlert.js";
import { alertPhase, isBeforeReady } from "../../pure/outerAlertPhase.js";
import { ADULT_NOTE, filterPicks, pickLineTail, pickVerdict, PICKS_BEFORE_READY, PICKS_HEADING, PICKS_LEAD, PICKS_NONE, PICKS_MORE_LINK, PICKS_TOP_OPEN, topBoats, venuesOf } from "../../pure/todayAiPicks.js";
import { getNowHHMMJST, getTodayJST, getYesterdayJST } from "../../utils/dateUtils";
import { trackEvent } from "../../utils/analytics.js";
import { OUTER_ALERT_HELP } from "../../pure/outerAlertBands.js";
import "./OuterAlertSection.css";

const FIRST_OPEN = 6; // 同じ /today のイン崩れの一覧と同じ件数
const TOP_OPEN = 3; // トップは締切の近い3件と /today への入口（オーナー 2026-12-10「質問3は b」）
const MOBILE_PICKS_OPEN = 2; // トップのスマホの AI予想で最初に見せる件数（オーナー 2026-12-25、案A）
// 全国の全レースの3着内の割合（研究の確認の期 2024-01-01〜2025-12-02、新人の艇を除く。帯の実績と同じ期間）
const BASE_TOP3 = { 5: "38%", 6: "30%" };
// 見出しの「?」の中身（仕組みは pure/outerAlertBands.js）。/today は過去の期間と外すレースも添える
const DETAIL_EXPLANATION = "過去の成績は2024年1月〜2025年12月2日。欠場・中止になったレースは一覧と結果から外します。アラートは全国の全レースの上位約6〜7%に付きます。";

// AI予想ページ（AiPredictionAlertDays.jsx）がこの節から読む
export { AlertRow };

/** 朝の予想の前（0:00〜）に、昨日の結果を添える。0件・取得の失敗では偽の「アラートなし」を出さない（失敗は失敗として出す） */
function YesterdayRecap({ mobile }) {
  const fold = useMobileFold(mobile);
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
      <MobileFold fold={fold} name="昨日のアラート" label="昨日の結果を見る">
        <AlertList items={state.items.slice(-3)} entries={state.entries} finish={state.finish} />
      </MobileFold>
    </div>
  );
}

function ClosedRecap({ closed, done, entries, finish, live }) {
  return (
    <>
      <p className="outer-alert__count">
        <span>
          確定 {done.n}件中{done.hit}件が3着内（締切の遅い{TOP_OPEN}件を下に）
        </span>
      </p>
      <AlertList items={closed.slice(-TOP_OPEN)} entries={entries} finish={finish} live={live} />
    </>
  );
}

/** 朝の予想の前（0:00〜）。偽の「アラートなし」を出さず、昨日の結果を添える */
function NotReady({ compact, mobile }) {
  return (
    <>
      <p className="outer-alert__empty" data-testid="outer-alert-not-ready">
        今日の予想は朝（8時ごろ）に出ます。
      </p>
      <YesterdayRecap mobile={mobile} />
      {compact && <TodayLink />}
    </>
  );
}

/** 畳みの外の「次の1件」に選手名と過去の割合を足す。展示後の判定がある行には朝の実績を出さない */
const withName = (it, entries, live) =>
  it && {
    ...it,
    name: entries.get(it.race_id)?.get(it.boat)?.name,
    note: live?.on.has(alertKey(it.race_id, it.boat)) ? "" : `${live ? PAST_LABEL.replace("過去の", "過去の朝の") : PAST_LABEL} ${pct(it.past.hit, it.past.n)}`,
  };

/** 展示後の判定がある時は、展示後に付いた艇の件数と対になるように「朝のアラート」と書く */
const countHead = (live) => (live ? "朝のアラート" : "アラート");

/** 一覧の下の成績の版: 展示後にありの行が全部同じ知っている版の時だけ。知らない版や版が混じる時は null（どの行の成績か言えない） */
function shownVersion(live) {
  const versions = new Set([...live.on].filter(([, on]) => on).map(([key]) => live.versions.get(key.split(":")[0])));
  const [version] = versions;
  return versions.size === 1 && liveRecordOf(version) ? version : null;
}

/** 朝と展示後だけの艇を、締切順の1つの一覧にする。旗が切れている時・トップは朝の一覧のまま */
function mergeLive(live, compact, { items, entries, finish }) {
  if (!live || compact || !(live.liveOnlyCount > 0)) return { items, entries, finish, merged: false };
  const byRace = new Map(entries);
  for (const [raceId, boats] of live.entries) byRace.set(raceId, new Map([...(byRace.get(raceId) ?? []), ...boats]));
  const all = [...items, ...live.items].sort(
    (a, b) => String(a.start_time ?? "99:99").localeCompare(String(b.start_time ?? "99:99")) || a.race_id.localeCompare(b.race_id) || a.boat - b.boat,
  );
  return { items: all, entries: byRace, finish: new Map([...live.finish, ...finish]), merged: true };
}

/** 件数と締切前の内訳。展示後に付いた艇を一覧に混ぜた時（mergedMorning が朝の件数）は内訳も添える */
function CountLine({ items, open, openByBoat, live, mergedMorning }) {
  const merged = mergedMorning !== null;
  return (
    <p className="outer-alert__count">
      <b>{merged ? "アラート" : countHead(live)} {items.length}件</b>
      {merged && <span>（朝 {mergedMorning}・展示後に付いた {items.length - mergedMorning}）</span>}
      <span>
        {open.length > 0
          ? `うち締切前 ${open.length}件（5号艇 ${openByBoat[5]}・6号艇 ${openByBoat[6]}）`
          : "今日の分はすべて締切を過ぎました"}
      </span>
    </p>
  );
}

/** 締切前がある（upcoming）か、全部の締切の後（closed）。全部の後は、トップにも今日の確定分（結果つき）を出す */
function AlertBody({ phase, items, open, closed, openByBoat, done, entries, finish, compact, fold, live, mergedMorning = null }) {
  return (
    <>
      <CountLine {...{ items, open, openByBoat, live, mergedMorning }} />
      {/* 締切の後の成績は、畳んでいても見せる */}
      {!fold.open && phase === "closed" && done.n > 0 && <p className="outer-alert__lead">確定 {done.n}件中{done.hit}件が3着内</p>}
      <MobileFold fold={fold} name="外枠が絡みやすいレース" label={phase === "closed" ? "結果を見る" : `締切の近い${Math.min(TOP_OPEN, open.length)}件を見る`} next={withName(open[0], entries, live)}>
        {phase === "upcoming" && <AlertList items={open.slice(0, compact ? TOP_OPEN : FIRST_OPEN)} entries={entries} live={live} />}
        {phase === "closed" && compact && <ClosedRecap {...{ closed, done, entries, finish, live }} />}
      </MobileFold>
      {compact && <TodayLink />}
      {!compact && open.length > FIRST_OPEN && (
        <TodayFold minWidth={1200} className="outer-alert__fold" label={`締切前の残り ${open.length - FIRST_OPEN}件`} ariaLabel="締切前の残りのアラート">
          <AlertList items={open.slice(FIRST_OPEN)} entries={entries} live={live} />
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
          <AlertList items={closed} entries={entries} finish={finish} live={live} />
        </details>
      )}
    </>
  );
}

/** 比べる相手: 全国の全レースのその艇番の3着以内 */
function AllBoats() {
  return (
    <>
      全部の5号艇の3着以内 {BASE_TOP3[5]}・<span className="outer-alert__nw">6号艇 {BASE_TOP3[6]}</span>
    </>
  );
}

/** 展示後の成績と、その期間と条件。展示後にありの行がある時だけ1回 */
function LiveSource({ live }) {
  const record = liveRecordOf(shownVersion(live));
  if (!record) return null;
  // 期間の行は「新人の艇を除く」の前で折る
  const [period, rookie] = say({ key: "liveSource" }).split("・新人");
  return (
    <>
      <div className="outer-alert__live-source">
        <p>{say({ key: "pastLive" })}</p>
        {/* 艇ごとに1行。数字の塊は折らない */}
        {[5, 6].map((boat) => {
          const [mine] = liveRecordRows(record, LIVE_ALERT_BASE, boat);
          return (
            <p key={boat}>
              {boat}号艇 <span className="outer-alert__nw">{say(mine.value)}（{say(mine.count)}）</span>
            </p>
          );
        })}
      </div>
      <p className="outer-alert__live-source">
        <DatedText text={`${period}・`} />
        <span className="outer-alert__nw">新人{rookie}</span>
      </p>
      <p className="outer-alert__live-source">
        <AllBoats />
      </p>
    </>
  );
}

/** 朝は付かず展示後に付いた艇。件数と成績は朝のアラートの物なので混ぜない。締切の後は着を出す。トップは入口だけ */
function LiveOnly({ live, nowHHMM, compact, morningNone }) {
  if (live?.failed) return <InlineFetchError message="展示後のアラートを読み込めませんでした" />;
  if (!live || live.liveOnlyCount === 0) return null;
  if (compact) return morningNone ? <TodayLink /> : null;
  const { open, closed } = splitByDeadline(live.items, nowHHMM);
  return (
    <div data-testid="outer-alert-live-only">
      <h3 className="outer-alert__live-head">{say({ key: "liveOnlyHead", params: { n: live.liveOnlyCount } })}</h3>
      {open.length > 0 && <AlertList items={open} entries={live.entries} live={live} />}
      {closed.length > 0 && <AlertList items={closed} entries={live.entries} finish={live.finish} live={live} />}
    </div>
  );
}

const hasLiveRecord = (live, phase) => live !== null && phase !== "notReady" && liveRecordOf(shownVersion(live)) !== null;

/** 朝の予想の後に、展示後だけの艇と展示後の成績の期間。旗が切れていれば何も出さない */
function LiveSection({ live, nowHHMM, compact, phase }) {
  if (live === null || phase === "notReady") return null;
  return (
    <>
      <LiveOnly {...{ live, nowHHMM, compact }} morningNone={phase === "none"} />
      <LiveSource live={live} />
    </>
  );
}

/** 展示後だけの艇がある日（と読み込みの間）は「ありません」と言わない */
function NoneMessage({ live }) {
  if (live?.loading || live?.liveOnlyCount > 0) return null;
  return (
    <p className="outer-alert__empty">
      今日はアラートのレースがありません（全国の全レースを見て、基準を超えた艇がいませんでした）。
    </p>
  );
}

function TodayCard({ compact, mobile = false, ...morning }) {
  const live = useLiveDayAlerts({ detail: !compact });
  const { items, entries, finish, merged } = mergeLive(live, compact, morning);
  const fold = useMobileFold(mobile);
  const nowHHMM = getNowHHMMJST();
  const split = splitByDeadline(items, nowHHMM);
  const done = judgeAlerts(split.closed, finish);
  const phase = alertPhase({ count: items.length, openCount: split.open.length, nowHHMM });
  return (
    <section className="outer-alert__card" data-testid="outer-alert-today">
      <h2>
        外枠が絡みやすいレース <TermHintButton termKey="outerAlertLead" explanation={`${!compact && items.length > 0 ? `${OUTER_ALERT_HELP}${DETAIL_EXPLANATION}` : OUTER_ALERT_HELP}${racerLabelNote()}`} />
      </h2>
      {phase === "notReady" && <NotReady compact={compact} mobile={mobile} />}
      {phase === "none" && <NoneMessage live={live} />}
      {(phase === "upcoming" || phase === "closed") && (
        <AlertBody {...{ phase, items, ...split, done, entries, finish, compact, fold, live }} mergedMorning={merged ? morning.items.length : null} />
      )}
      <LiveSection live={merged ? { ...live, liveOnlyCount: 0 } : live} {...{ nowHHMM, compact, phase }} />
      {/* 展示後の成績を出す時は、全部の艇の割合は成績の段に置き、断りと離す */}
      <p className="outer-alert__notbuy">
        買い目ではありません。
        {!hasLiveRecord(live, phase) && <AllBoats />}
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
        <ValueTag after={isOuterAlertLiveEnabled(getTodayJST()) ? false : null} />
      </h2>
      {data.status === "error" && <InlineFetchError message="今日の AI予想を読み込めませんでした" />}
      {data.status === "loading" && <div aria-busy="true" className="ai-picks__wait" />}
      {data.status === "ok" && items.length === 0 && (
        <p className="outer-alert__empty" data-testid="ai-picks-empty">{isBeforeReady(nowHHMM) ? PICKS_BEFORE_READY : PICKS_NONE}</p>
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
