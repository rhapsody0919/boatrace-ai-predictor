/**
 * /ai-prediction の「今日のアラート」と「昨日のアラートの結果」（案B、オーナー 12/16「AI予想のページは案Bで作る」）。
 * 設計: docs/design/ai-prediction-page/spec.md §3。行の見た目と取得は /today の「外枠が絡みやすいレース」と同じ物を使う（再実装しない）。
 *
 * - 今日: これから走る行を締切の近い順に3件（無い日は直近に終わった3件）＋全件は /today へ。締切の後の行だけ着を付け、前の行は事前の割合を出す。今日の途中の合計率は出さない（午前のレースだけの率になる）
 * - 昨日: 全件を1件ずつ。外れた行も同じ高さで並べる。率は日ごとの見出しにせず「n件中m件」だけ
 * - 欠場・中止のレースは一覧と分母から外し、外した件数を書く（消して見せない）
 */
// i18n-allow-file: /ai-prediction は ja 専用のページ
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import InlineFetchError from "../InlineFetchError";
import { AlertRow } from "../digest/OuterAlertSection.jsx";
import OuterAlertDroppedNote from "../digest/OuterAlertDroppedNote.jsx";
import { isOuterAlertLiveEnabled } from "../../config/featureFlags.js";
import { getOuterAlertDay, getOuterAlertRecentDaily } from "../../services/predictionQueries5.js";
import { alertResultLabel as resultLabel, droppedAlerts, listAlerts, resultsFromDaily, splitByDeadline } from "../../pure/outerAlert.js";
import { shortAlerts } from "../../pure/aiPredictionAlertShort.js";
import { OUTER_ALERT_BAND_PAST } from "../../pure/outerAlertBands.js";
import { alertPhase } from "../../pure/outerAlertPhase.js";
import AiPredictionFavList from "./AiPredictionFavList.jsx";
import { picksView, pctOf } from "../../pure/aiPredictionPicksView.js";
import { getNowHHMMJST, getTodayJST, getYesterdayJST } from "../../utils/dateUtils";
import "../digest/OuterAlertSection.css";

const DISCLAIMER = "結果を保証するものではありません。";

/** 昨日のまとめの材料。形の崩れた picks でアラートの一覧まで消さないよう、ここだけで失敗を受ける（理由: 一覧と別の材料のため） */
function picksOfRow(row) {
  try {
    return row ? picksView([row]) : null;
  } catch (error) {
    console.error("昨日の当たった割合を作れませんでした:", error);
    return null;
  }
}

/** その日の予測の行のうち、アラートの付いた艇の数（欠場・中止で外す前） */
const alertCount = (predictions) =>
  predictions.reduce((n, p) => n + (p.alert5_band != null ? 1 : 0) + (p.alert6_band != null ? 1 : 0), 0);

function useAlertDay(date) {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let alive = true;
    getOuterAlertDay(date)
      .then((day) => {
        if (!alive) return;
        const items = listAlerts(day);
        const lost = droppedAlerts(day);
        setState({ status: "ok", items, absentFailed: day.absentFailed, entries: day.entries, finish: day.finishByRace, lost, dropped: alertCount(day.predictions) - items.length - lost.total });
      })
      .catch((error) => {
        console.error("アラートを読み込めませんでした:", error);
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, [date]);
  return state;
}

const mdOf = (date) => {
  const [, m, d] = date.split("-");
  return `${Number(m)}月${Number(d)}日`;
};

function Dropped({ n, reason = "欠場・中止の" }) {
  if (n <= 0) return null;
  return <p className="ai-pred__note">{reason}レースのアラート {n}件（一覧と件数から除く）</p>;
}

function Wait({ children }) {
  return <p className="ai-pred__note">{children}</p>;
}

export function TodayAlerts() {
  const date = getTodayJST();
  const day = useAlertDay(date);
  return (
    <section className="ai-pred__card" id="today" data-testid="ai-pred-today">
      <h2>今日のアラート（5・6号艇の3着以内）</h2>
      {day.status === "loading" && <div aria-busy="true" style={{ minHeight: "14rem" }} />}
      {day.status === "error" && <InlineFetchError message="今日のアラートを読み込めませんでした" />}
      {day.status === "ok" && <TodayBody date={date} day={day} />}
    </section>
  );
}

function TodayBody({ date, day }) {
  const morningTag = isOuterAlertLiveEnabled(date);
  const nowHHMM = getNowHHMMJST();
  const split = splitByDeadline(day.items, nowHHMM);
  const phase = alertPhase({ count: day.items.length, openCount: split.open.length, nowHHMM });
  // 全部が欠場・中止で外れた日は、朝の時刻でも「朝に出ます」「基準を超えた艇がいませんでした」と言わない
  if (day.items.length === 0 && day.lost.total + day.dropped > 0)
    return (
      <>
        <p className="ai-pred__lead">アラート 0件</p>
        <OuterAlertDroppedNote dropped={day.lost} />
        <Dropped n={day.dropped} reason="中止の" />
      </>
    );
  if (phase === "notReady") return <Wait>今日の予想は朝（8時ごろ）に出ます。昨日の結果は下にあります。</Wait>;
  if (phase === "none") return <Wait>今日はアラートのレースがありません（全国の全レースを見て、基準を超えた艇がいませんでした）。</Wait>;
  const closedIds = new Set(split.closed.map((it) => `${it.race_id}-${it.boat}`));
  const shown = shortAlerts(split);
  return (
    <>
      <p className="ai-pred__lead">
        {split.open.length > 0 ? "締切の近い" : "締切を過ぎた直近"}{shown.length}件（全{day.items.length}件）
      </p>
      <ol className="outer-alert__list" data-testid="ai-pred-today-list">
        {shown.map((it) => (
          <AlertRow
            key={`${it.race_id}-${it.boat}`}
            it={it}
            entries={day.entries}
            result={closedIds.has(`${it.race_id}-${it.boat}`) ? resultLabel(it, day.finish) : null}
            morningTag={morningTag}
          />
        ))}
      </ol>
      <OuterAlertDroppedNote dropped={day.lost} failed={day.absentFailed} />
      <Dropped n={day.dropped} reason="中止の" />
      <p className="ai-pred__note">
        アラートは買い目ではありません。
        <br />
        <Link to="/today#outer-alert">全{day.items.length}件の一覧と全レースを見る ›</Link>
      </p>
      <p className="ai-pred__notice">{DISCLAIMER}</p>
    </>
  );
}

/**
 * 昨日の結果。一覧の材料（締切・選手）は getOuterAlertDay、着と除外（返還・欠場・中止・3着がそろわないレース）は
 * 朝のジョブが書いた outer_alert_daily.alerts をそのまま使う（研究の集計・/today と同じ分母にそろえる）
 */
function useYesterday(date) {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let alive = true;
    Promise.all([getOuterAlertDay(date), getOuterAlertRecentDaily()])
      .then(([day, daily]) => {
        if (!alive) return;
        const row = daily.find((r) => r.race_date === date) ?? null;
        const res = resultsFromDaily(row);
        const rows = (res?.rows ?? []).map((r) => ({
          ...r,
          past: OUTER_ALERT_BAND_PAST[r.boat][r.band],
          start_time: String(day.races.get(r.race_id)?.start_time ?? "").slice(0, 5) || null,
        }));
        setState({ status: "ok", ready: res !== null, rows, entries: day.entries, dropped: row ? row.alerts.filter((a) => a.excluded).length : 0, picks: picksOfRow(row) });
      })
      .catch((error) => {
        console.error("昨日のアラートを読み込めませんでした:", error);
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, [date]);
  return state;
}

export function YesterdayAlerts() {
  const date = getYesterdayJST();
  const day = useYesterday(date);
  return (
    <section className="ai-pred__card" id="yesterday" data-testid="ai-pred-yesterday">
      <h2>昨日のアラートの結果（全件）</h2>
      {day.status === "loading" && <div aria-busy="true" style={{ minHeight: "14rem" }} />}
      {day.status === "error" && <InlineFetchError message="昨日のアラートの結果を読み込めませんでした" />}
      {day.status === "ok" && !day.ready && <Wait>昨日の結果の集計はまだ出ていません。</Wait>}
      {day.status === "ok" && day.ready && day.rows.length === 0 && <Wait>昨日はアラートのレースがありませんでした。</Wait>}
      {day.status === "ok" && day.ready && day.rows.length > 0 && <YesterdayBody date={date} day={day} />}
      {day.status === "ok" && day.ready && day.picks && <YesterdayPicks view={day.picks} date={date} />}
    </section>
  );
}

const rankLabel = (r) => ({ text: r.rank === null ? "着なし" : `${r.rank}着`, hit: r.top3 });

/**
 * 昨日の全レースのまとめ（アラートの有無と別の節。picks が無い日・形が崩れた日は出さない）:
 * AI予想タブの本命の1着の件数と、同じ日の1号艇の1着（表と同じ部品。「つまり」の文は出さない、オーナー 12/20）
 */
function YesterdayPicks({ view, date }) {
  const [fav] = view.rows;
  const b1 = fav.versus[0];
  return (
    <div className="ai-pred__yday-all" data-testid="ai-pred-yesterday-picks">
      <h3>昨日の全レースのまとめ</h3>
      <p className="ai-pred__fine">アラートの有無によらず、結果が確定した昨日の全レース（返還・欠場・中止のあったレースは除く）の結果をもとに出しています。</p>
      <p className="ai-pred__lead">
        AI予想タブの本命（1着の見込みが最も高い艇）が1着: <strong>{fav.n}レース中{fav.hit}回（<span className={fav.grey ? "ai-pred__grey" : undefined}>{pctOf(fav.hit / fav.n)}</span>）</strong>
        <br />
        同じ日に1号艇が1着: <strong>同じ{b1.n}レース中{b1.hit}回（{pctOf(b1.hit / b1.n)}）</strong>
      </p>
      <AiPredictionFavList date={date} />
    </div>
  );
}

function YesterdayBody({ date, day }) {
  const morningTag = isOuterAlertLiveEnabled(date);
  const byBoat = (boat) => {
    const rows = day.rows.filter((r) => r.boat === boat);
    return `${boat}号艇は${rows.length}件中${rows.filter((r) => r.top3).length}件`;
  };
  return (
    <>
      <p className="ai-pred__lead">
        {mdOf(date)}の{day.rows.length}件のうち、{byBoat(5)}、{byBoat(6)}が3着以内。
      </p>
      <ol className="outer-alert__list" data-testid="ai-pred-yesterday-list">
        {day.rows.map((it) => (
          <AlertRow key={`${it.race_id}-${it.boat}`} it={it} entries={day.entries} result={rankLabel(it)} morningTag={morningTag} />
        ))}
      </ol>
      <Dropped n={day.dropped} reason="欠場・返還・中止などで結果を数えない" />
      <p className="ai-pred__note">1日の件数は少なく、割合は大きくぶれます。</p>
    </>
  );
}
