/**
 * /ai-prediction の「今日のアラート」と「昨日のアラートの結果」（案B、オーナー 12/16「AI予想のページは案Bで作る」）。
 * 設計: docs/design/ai-prediction-page/spec.md §3。行の見た目と取得は /today の「外枠が絡みやすいレース」と同じ物を使う（再実装しない）。
 *
 * - 今日: 締切の近い順に全件。締切の後の行だけ着を付け、前の行は事前の割合を出す。今日の途中の合計率は出さない（午前のレースだけの率になる）
 * - 昨日: 全件を1件ずつ。外れた行も同じ高さで並べる。率は日ごとの見出しにせず「n件中m件」だけ
 * - 欠場・中止のレースは一覧と分母から外し、外した件数を書く（消して見せない）
 */
// i18n-allow-file: /ai-prediction は ja 専用のページ
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import InlineFetchError from "../InlineFetchError";
import { AlertRow } from "../digest/OuterAlertSection.jsx";
import { getOuterAlertDay } from "../../services/predictionQueries5.js";
import { alertResultLabel as resultLabel, judgeAlerts, listAlerts, splitByDeadline } from "../../pure/outerAlert.js";
import { alertPhase } from "../../pure/outerAlertPhase.js";
import { getNowHHMMJST, getTodayJST, getYesterdayJST } from "../../utils/dateUtils";
import "../digest/OuterAlertSection.css";

const DISCLAIMER = "結果を保証するものではありません。";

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
        setState({ status: "ok", items, entries: day.entries, finish: day.finishByRace, dropped: alertCount(day.predictions) - items.length });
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

function Dropped({ n }) {
  if (n <= 0) return null;
  return <p className="ai-pred__note">欠場・中止になったレースのアラート {n}件は、一覧にも件数にも入れていません。</p>;
}

function Wait({ children }) {
  return <p className="ai-pred__note">{children}</p>;
}

export function TodayAlerts() {
  const date = getTodayJST();
  const day = useAlertDay(date);
  return (
    <section className="ai-pred__card" id="today" data-testid="ai-pred-today">
      <h2>今日のアラート（5号艇・6号艇）</h2>
      {day.status === "loading" && <div aria-busy="true" style={{ minHeight: "14rem" }} />}
      {day.status === "error" && <InlineFetchError message="今日のアラートを読み込めませんでした" />}
      {day.status === "ok" && <TodayBody date={date} day={day} />}
    </section>
  );
}

function TodayBody({ day }) {
  const nowHHMM = getNowHHMMJST();
  const split = splitByDeadline(day.items, nowHHMM);
  const phase = alertPhase({ count: day.items.length, openCount: split.open.length, nowHHMM });
  if (phase === "notReady") return <Wait>今日の予想は朝（8時ごろ）に出ます。昨日の結果は下にあります。</Wait>;
  if (phase === "none") return <Wait>今日はアラートのレースがありません（全国の全レースを見て、基準を超えた艇がいませんでした）。</Wait>;
  const closedIds = new Set(split.closed.map((it) => `${it.race_id}-${it.boat}`));
  return (
    <>
      <p className="ai-pred__lead">
        朝に作った予想です。締切の後は書き換えません。結果が出た行と、まだの行を同じ大きさで並べます（締切の近い順、全{day.items.length}件）。
      </p>
      <ol className="outer-alert__list" data-testid="ai-pred-today-list">
        {day.items.map((it) => (
          <AlertRow
            key={`${it.race_id}-${it.boat}`}
            it={it}
            entries={day.entries}
            result={closedIds.has(`${it.race_id}-${it.boat}`) ? resultLabel(it, day.finish) : null}
          />
        ))}
      </ol>
      <Dropped n={day.dropped} />
      <p className="ai-pred__note">
        アラートは「3着以内に入りやすいかの目安」で、舟券の買い目ではありません。行の割合は、同じ見込みの区分の過去のレースで、その艇が3着内に入った割合です。
        <Link to="/today#outer-alert"> 今日のデータで全レースを見る ›</Link>
      </p>
      <p className="ai-pred__notice">{DISCLAIMER}</p>
    </>
  );
}

export function YesterdayAlerts() {
  const date = getYesterdayJST();
  const day = useAlertDay(date);
  if (day.status === "ok" && day.items.length === 0 && day.dropped <= 0) {
    return (
      <section className="ai-pred__card" id="yesterday">
        <h2>昨日のアラートの結果（全件）</h2>
        <Wait>昨日はアラートのレースがありませんでした。</Wait>
      </section>
    );
  }
  return (
    <section className="ai-pred__card" id="yesterday" data-testid="ai-pred-yesterday">
      <h2>昨日のアラートの結果（全件）</h2>
      {day.status === "loading" && <div aria-busy="true" style={{ minHeight: "14rem" }} />}
      {day.status === "error" && <InlineFetchError message="昨日のアラートの結果を読み込めませんでした" />}
      {day.status === "ok" && <YesterdayBody date={date} day={day} />}
    </section>
  );
}

function YesterdayBody({ date, day }) {
  const done = judgeAlerts(day.items, day.finish);
  const byBoat = (boat) => {
    const rows = done.rows.filter((r) => r.boat === boat);
    return `${boat}号艇は${rows.length}件中${rows.filter((r) => r.top3).length}件`;
  };
  return (
    <>
      <p className="ai-pred__lead">
        {mdOf(date)}の{day.items.length}件。確定した{done.n}件のうち、{byBoat(5)}、{byBoat(6)}が3着以内。
        {done.pending > 0 && `（結果が未確定の${done.pending}件は件数に入れていません）`}
        入らなかった行も同じ高さで全部並べます。
      </p>
      <ol className="outer-alert__list" data-testid="ai-pred-yesterday-list">
        {day.items.map((it) => (
          <AlertRow key={`${it.race_id}-${it.boat}`} it={it} entries={day.entries} result={resultLabel(it, day.finish)} />
        ))}
      </ol>
      <Dropped n={day.dropped} />
      <p className="ai-pred__note">1日の件数は少なく、日ごとの割合は大きくぶれます。日ごとの割合は見出しにしません。</p>
    </>
  );
}
