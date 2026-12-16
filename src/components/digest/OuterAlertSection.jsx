/**
 * トップと /today の「外枠が絡みやすいレース」（5号艇・6号艇アラート、spec FR-1、承認モック docs/design/outer-boats-alert/mock/ の4版）。
 * この PR は今日のアラート（締切の近い順・今日の確定分）。昨日の結果と直近30日は次の PR。組み立ては src/pure/outerAlert.js。
 * 見出しと定義は 12/9 の言葉の審査（外枠＝5・6号艇、絡む＝3着以内）。公開は isOuterAlertEnabled（OUTER_ALERT_PUBLIC は false のまま）。
 * 「読みの材料」として出し、買い目・回収は出さない（依頼元 12/10、研究で回収は100%を越えなかった）。
 */
// i18n-allow-file: 新しい節は ja だけ（置き場の親が i18n.resolvedLanguage === "ja" のときだけ描く）
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import BoatBadge from "../race/BoatBadge";
import TermHintButton from "../race/TermHintButton.jsx";
import InlineFetchError from "../InlineFetchError";
import OuterRookieCard from "./OuterRookieCard";
import { getOuterAlertDay } from "../../services/predictionQueries5.js";
import {
  judgeAlerts,
  listAlerts,
  splitByDeadline,
} from "../../pure/outerAlert.js";
import { alertPhase } from "../../pure/outerAlertPhase.js";
import { getNowHHMMJST, getTodayJST, getYesterdayJST } from "../../utils/dateUtils";
import "./OuterAlertSection.css";

const FIRST_OPEN = 6; // 同じ /today のイン崩れの一覧と同じ件数
const TOP_OPEN = 3; // トップは締切の近い3件と /today への入口（オーナー 2026-12-10「質問3は b」）
// 全国の全レースの3着内の割合（研究の確認の期 2024-01-01〜2025-12-02、新人の艇を除く。帯の実績と同じ期間）
const BASE_TOP3 = { 5: "38.2%", 6: "30.4%" };

// 見出しの「?」の中身。1行の短い見出しにするため、仕組みの説明はここへ移した（オーナー 12/16 案C）
const LEAD_EXPLANATION =
  "AI の見込み（朝の出走表と前日までの走から）で、5号艇・6号艇（外枠）が3着以内に入る見込みが高いレースに「5号艇アラート」「6号艇アラート」を付けます。全国の今日のレースが対象で、締切の近い順に並べています。行の右の割合は、同じくらいの見込みだった過去のレースで、その艇が実際に3着内に入った割合です。";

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

/** 締切の後の行の着（未確定・着の無い艇も出す）。3着内は ✓ つきの緑、圏外は枠なしの灰字 */
function resultLabel(it, finish) {
  const f = finish.get(it.race_id);
  if (!f) return { text: "未確定", hit: false };
  if (!f.has(it.boat)) return { text: "着なし", hit: false };
  const rank = f.get(it.boat);
  return { text: `${rank}着`, hit: rank <= 3 };
}

/** 1レース1行（オーナー 12/16 案C）。締切前は右に3着内の見込み%と過去の「N件中n件」、締切の後は着と事前の見込み% */
function AlertRow({ it, entries, result = null }) {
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
  return (
    <ol className="outer-alert__list">
      {items.map((it) => (
        <AlertRow
          key={`${it.race_id}-${it.boat}`}
          it={it}
          entries={entries}
          result={finish && resultLabel(it, finish)}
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
function AlertBody({ phase, items, open, closed, openByBoat, done, entries, finish, compact }) {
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
      {phase === "upcoming" && <AlertList items={open.slice(0, compact ? TOP_OPEN : FIRST_OPEN)} entries={entries} />}
      {phase === "closed" && compact && <ClosedRecap {...{ closed, done, entries, finish }} />}
      {compact && <TodayLink />}
      {!compact && open.length > FIRST_OPEN && (
        <details className="outer-alert__fold">
          <summary>締切前の残り {open.length - FIRST_OPEN}件</summary>
          <AlertList items={open.slice(FIRST_OPEN)} entries={entries} />
        </details>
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

function TodayCard({ items, entries, finish, compact }) {
  const nowHHMM = getNowHHMMJST();
  const split = splitByDeadline(items, nowHHMM);
  const done = judgeAlerts(split.closed, finish);
  const phase = alertPhase({ count: items.length, openCount: split.open.length, nowHHMM });
  return (
    <section className="outer-alert__card" data-testid="outer-alert-today">
      <h2>
        外枠が絡みやすいレース <TermHintButton termKey="outerAlertLead" explanation={LEAD_EXPLANATION} />
      </h2>
      {phase === "notReady" && <NotReady compact={compact} />}
      {phase === "none" && (
        <p className="outer-alert__empty">
          今日はアラートのレースがありません（全国の全レースを見て、基準を超えた艇がいませんでした）。
        </p>
      )}
      {(phase === "upcoming" || phase === "closed") && (
        <AlertBody {...{ phase, items, ...split, done, entries, finish, compact }} />
      )}
      {!compact && items.length > 0 && (
        <p className="outer-alert__note">
          3着内の割合は、同じくらいの見込みだった過去のレースで、その艇が実際に3着内に入った割合（2024年1月〜2025年12月2日、新人の艇を除く）。同じ期間の全国の全レースでは
          5号艇 {BASE_TOP3[5]}・6号艇 {BASE_TOP3[6]}
          。欠場・中止になったレースは一覧と結果から外します。アラートは、5号艇・6号艇それぞれで、その艇の見込みが高い順に全国の全レースの上位約6〜7%に付きます。
        </p>
      )}
      <p className="outer-alert__notbuy">
        3着内に入りやすいかの目安で、舟券の買い目ではありません。
        {compact && ` 全国の全レースの3着内は5号艇 ${BASE_TOP3[5]}・6号艇 ${BASE_TOP3[6]}。`}
      </p>
    </section>
  );
}

/** 外枠・新人の2枚で断りを1つにする（同じ文が2枚の下に並んでいた）。2枚の取得が失敗・読み込み中でも出す */
function Disclaimer() {
  return (
    <p className="outer-alert__disc" data-testid="outer-alert-disc">
      上の2つの節の数字は過去の記録で、今日の結果を保証するものではありません。舟券の投票は、日本国内に住む20歳以上の方だけができます。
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

/** compact: トップ用（締切の近い3件と /today への入口）。/today は全件 */
export default function OuterAlertSection({ compact = false }) {
  const data = useTodayAlerts();
  // 新人の節（FR-2）はアラートの取得の成否と別に出す
  return (
    // トップ（compact）は2枚とも読み込みの後に入るので、枠に画面の高さを先に取り、下の会場の一覧を初めから画面の外に置く（CLS）
    <div className={compact ? "outer-alert outer-alert--top" : "outer-alert"} id="outer-alert">
      {data.status === "error" && (
        <InlineFetchError message="外枠が絡みやすいレースを読み込めませんでした" />
      )}
      {data.status === "ok" && (
        <TodayCard
          items={data.items}
          entries={data.entries}
          finish={data.finish}
          compact={compact}
        />
      )}
      {/* 新人の節はアラートの取得が済んでから出す。先に出すと、後から上に入るアラートの節に押し下げられる（夜のトップの CLS 0.10、2026-12-13） */}
      {data.status !== "loading" && <OuterRookieCard compact={compact} />}
      {/* 断りはアラートの取得が済んでから出す（先に出すと、後から上に入る2枚に押し下げられる） */}
      {data.status !== "loading" && <Disclaimer />}
    </div>
  );
}
