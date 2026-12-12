/**
 * 会場ページの「今節のモーター」（BOA-1744。見せ方はオーナーが 2026-12-01 にモック第2版で承認、
 * 作り方は docs/design/venue-meet-motors/plan.md）。今節に使われる機の、前節までの通算の3つの率と今日の出番の表。
 * - 節の中かは race_series（帯と同じ getSeriesOfDate）で決める。帯は SG〜G2 しか出ないので帯の有無では決めない
 * - 取得は節が画面に近づいてから（世代の全走を読むので重い）。失敗は InlineFetchError（「データなし」にしない）
 * - 節の外・世代が分からない・走が少ない節は、全機の2連率の順位へのリンクの1行だけ
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { getSeriesOfDate } from "../../services/scheduleQueries.js";
import { getVenueMeetMotors } from "../../services/motorQueries9.js";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import { RATE_KEYS, hasEnoughMotors, meetNameOf, tableRows } from "../../pure/venueMeetMotors.js";
import BoatBadge from "../race/BoatBadge";
import VenueMeetMotorsTrend from "./VenueMeetMotorsTrend";
import InlineFetchError from "../InlineFetchError";
import "./VenueMeetMotorsSection.css";

export const VENUE_MEET_MOTORS_ID = "venue-meet-motors";
const fmtRate = (v) => (v === null ? "—" : v.toFixed(1));
const slashDate = (d) => `${+d.slice(0, 4)}/${+d.slice(5, 7)}/${+d.slice(8)}`;

// 画面に近づいたら1回だけ true（useVisibleOnce は鍵ごとに一生1回なので、ページに戻ったときに取り直せない）
function useNear() {
  const ref = useRef(null);
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return undefined;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  return [ref, near];
}

function RankingLine({ venueCode, reason }) {
  const { t } = useTranslation();
  const localize = useLocalizedPath();
  return (
    <p className="vmm-line" data-testid="venue-meet-motors-line">
      {reason && `${t(`venueMeetMotors.${reason}`)} `}
      <Link to={localize(`/winning-technique?tab=motorranking&venue_code=${venueCode}`)}>{t("venueMeetMotors.rankingLink")} →</Link>
    </p>
  );
}

// 今日の出番。R はそのレースへのリンク、時刻は締切、丸い札は号艇（ファン評価 2026-12-01）
function Slots({ m, raceIdOf, startTimes }) {
  const localize = useLocalizedPath();
  return m.slots.map((s) => (
    <span key={s.raceNumber} className="vmm-slot">
      <Link to={localize(`/race/${raceIdOf(s.raceNumber)}`)}>{s.raceNumber}R</Link> {startTimes.get(s.raceNumber) ?? ""}
      <BoatBadge n={s.boat} size="xs" />
    </span>
  ));
}

// 375px は走数と出番を名前の下へ、広い幅は列に（モック第2版。どちらを出すかは CSS の幅で切り替える）
function MotorRow({ m, raceIdOf, startTimes }) {
  const { t } = useTranslation();
  const slots = <Slots m={m} raceIdOf={raceIdOf} startTimes={startTimes} />;
  return (
    <tr data-testid="venue-meet-motors-row">
      <td className="vmm-motor">{m.motor}</td>
      <td className="vmm-name">
        <span translate="no">{m.racerName ?? "—"}</span> <small>{m.grade}</small>
        <div className="vmm-sub vmm-narrow">
          <small>{t("venueMeetMotors.runs", { n: m.runs })}</small>
          {slots}
        </div>
      </td>
      {RATE_KEYS.map((k) => (
        <td key={k} className="vmm-rate">
          <span className={m.marks[k] ? `vmm-${m.marks[k]}` : undefined}>{fmtRate(m[k])}</span>
        </td>
      ))}
      <td className="vmm-runs vmm-wide">{m.runs}</td>
      <td className="vmm-wide">
        <div className="vmm-sub">{slots}</div>
      </td>
    </tr>
  );
}

function MotorTable({ data, meet, venueCode, today, startTimes }) {
  const { t } = useTranslation();
  const raceIdOf = (n) => `${today}-${String(venueCode).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
  // 既定は3つの率のどれかで上位・下位に入った機だけ、「全機を見る」で全機（モック第2版）。
  // tableRows は機の値をそのまま行に広げ、率ごとの印（marks）を足す
  const [all, setAll] = useState(false);
  const moreRef = useRef(null);
  // 全機から戻すと表が縮むので、押したボタンを画面の中に保つ（ファン評価 2026-12-01）
  const toggle = () => {
    setAll((v) => !v);
    requestAnimationFrame(() => moreRef.current?.scrollIntoView?.({ block: "nearest" }));
  };
  const rows = tableRows(new Map(data.motors.map((m) => [m.motor, m])), { all });
  return (
    <>
      <p className="vmm-desc">
        {t("venueMeetMotors.desc", { meet: meetNameOf(meet) ?? t("venueMeetMotors.thisMeet"), count: data.motors.length, since: slashDate(data.since) })}
      </p>
      <p className="vmm-key">
        <span className="vmm-high">{t("venueMeetMotors.high")}</span>
        <span className="vmm-low">{t("venueMeetMotors.low")}</span>
        {t("venueMeetMotors.keyNote")}
      </p>
      <table className="vmm-table">
        <thead>
          <tr>
            <th>{t("venueMeetMotors.colMotor")}</th>
            <th>
              <span className="vmm-narrow">{t("venueMeetMotors.colUserNarrow")}</span>
              <span className="vmm-wide">{t("venueMeetMotors.colUser")}</span>
            </th>
            {RATE_KEYS.map((k) => <th key={k}>{t(`venueMeetMotors.${k}`)}</th>)}
            <th className="vmm-wide">{t("venueMeetMotors.colRuns")}</th>
            <th className="vmm-wide">{t("venueMeetMotors.colSlots")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => <MotorRow key={m.motor} m={m} raceIdOf={raceIdOf} startTimes={startTimes} />)}
        </tbody>
      </table>
      <button ref={moreRef} type="button" className="vmm-more" aria-expanded={all} onClick={toggle}>
        {all
          ? t("venueMeetMotors.showPicked")
          : t("venueMeetMotors.showAll", { rest: data.motors.length - rows.length, count: data.motors.length })}
      </button>
      <p className="vmm-foot">{t("venueMeetMotors.note", { since: slashDate(data.since) })}</p>
    </>
  );
}

function useMeetMotors(venueCode, today, near) {
  const [retry, setRetry] = useState(0);
  const key = `${venueCode}-${today}-${retry}`;
  const [meet, setMeet] = useState({ key: null, value: undefined });
  const [data, setData] = useState({ key: null, value: null });
  const [failedKey, setFailedKey] = useState(null);
  const fail = (err) => {
    console.error("今節のモーターの取得に失敗", err?.message ?? String(err));
    setFailedKey(key);
  };
  // 節の中かは軽いので先に引く（帯と同じ取得でキャッシュも共有）。重い取得は画面に近づいてから
  useEffect(() => {
    getSeriesOfDate(venueCode, today).then((value) => setMeet({ key, value }), fail);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- key が venueCode・today・retry を含む
  const meetStart = meet.key === key ? meet.value?.start_date : undefined;
  useEffect(() => {
    if (!near || !meetStart) return;
    getVenueMeetMotors(venueCode, meetStart, today).then((value) => setData({ key, value }), fail);
  }, [near, meetStart, key]); // eslint-disable-line react-hooks/exhaustive-deps -- 同上
  return {
    failed: failedKey === key,
    meet: meet.key === key ? meet.value : undefined,
    data: data.key === key ? data.value : null,
    retry: () => setRetry((n) => n + 1),
  };
}

/**
 * 節の見出しの日付の行の横の、今節のモーターへのページ内リンク。節の中の日だけ出す（帯と同じ getSeriesOfDate、キャッシュを共有）。
 * 375px では節がレース一覧12R分の下になる。行を足すと最初のレースカードを押し下げるので、既存の行の中に置く
 */
export function VenueMeetMotorsLink({ venueCode, today }) {
  const { t } = useTranslation();
  const [inMeet, setInMeet] = useState(false);
  useEffect(() => {
    let cancelled = false;
    // 失敗はリンクを出さないだけ（節の本体が失敗を出す）
    getSeriesOfDate(venueCode, today).then((meet) => !cancelled && setInMeet(Boolean(meet)), () => {});
    return () => {
      cancelled = true;
    };
  }, [venueCode, today]);
  if (!inMeet) return null;
  return (
    <span className="vmm-day-link">
      {" / "}
      <a href={`#${VENUE_MEET_MOTORS_ID}`} data-testid="venue-meet-motors-link">{t("venueMeetMotors.pageLink")}</a>
    </span>
  );
}

// 表と図を横に並べる（1200px 以上、VenueRaceListPage.css の .vmm-pair）。図は縦が固定で 19機の表より約380px 短く、下が空いたので、
// 並ぶときだけ表の高さに近づける。上限を超えて伸ばすと線が間延びするので、差は少し残す。図の縦以外（見出し・タブ・凡例・点を押した行）は約211px（目安）
const TREND_CHROME = 211;
const TREND_MAX = 560;
function MotorPair({ data, meet, venueCode, today, startTimes }) {
  const tableRef = useRef(null);
  const [tableH, setTableH] = useState(null);
  useLayoutEffect(() => {
    const el = tableRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const mq = window.matchMedia("(min-width: 1200px)");
    const sync = () => setTableH(mq.matches ? Math.round(el.getBoundingClientRect().height) : null);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    mq.addEventListener("change", sync);
    return () => {
      ro.disconnect();
      mq.removeEventListener("change", sync);
    };
  }, []);
  const height = tableH == null ? undefined : Math.min(TREND_MAX, Math.max(280, tableH - TREND_CHROME));
  return (
    <div className="vmm-pair">
      <div ref={tableRef}>
        <MotorTable data={data} meet={meet} venueCode={venueCode} today={today} startTimes={startTimes} />
      </div>
      <div>
        <VenueMeetMotorsTrend data={data} height={height} />
      </div>
    </div>
  );
}

export default function VenueMeetMotorsSection({ venueCode, today, startTimes }) {
  const { t } = useTranslation();
  const [ref, near] = useNear();
  const { failed, meet, data, retry } = useMeetMotors(venueCode, today, near);

  if (meet === null) return <RankingLine venueCode={venueCode} />;
  let body = <p className="vmm-loading">{t("venueMeetMotors.loading")}</p>;
  if (failed) {
    body = <InlineFetchError message={t("venueMeetMotors.fetchError")} onRetry={retry} />;
  } else if (data && (data.state !== "ok" || !hasEnoughMotors(new Map(data.motors.map((m) => [m.motor, m]))))) {
    body = <RankingLine venueCode={venueCode} reason="fewRuns" />;
  } else if (data) {
    body = (
      <>
        <MotorPair data={data} meet={meet} venueCode={venueCode} today={today} startTimes={startTimes} />
        <RankingLine venueCode={venueCode} />
      </>
    );
  }
  return (
    <section id={VENUE_MEET_MOTORS_ID} ref={ref} className="vmm-card" data-testid="venue-meet-motors">
      <h2>{t("venueMeetMotors.title")}</h2>
      {body}
    </section>
  );
}
