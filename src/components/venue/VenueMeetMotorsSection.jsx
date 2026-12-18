/**
 * 会場ページの「今節のモーター」（BOA-1744。見せ方はオーナーが 2026-12-01 にモック第2版で承認、
 * 作り方は docs/design/venue-meet-motors/plan.md）。今節に使われる機の、前節までの通算の3つの率と今日の出番の表。
 * - 節の中かは race_series（帯と同じ getSeriesOfDate）で決める。帯は SG〜G2 しか出ないので帯の有無では決めない
 * - 取得は節が画面に近づいてから（世代の全走を読むので重い）。失敗は InlineFetchError（「データなし」にしない）
 * - 節の外・世代が分からない・走が少ない節は、全機の2連率の順位へのリンクの1行だけ
 */
import { useEffect, useRef, useState } from "react";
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
function MotorRow({ m, raceIdOf, startTimes, picked, onPick }) {
  const { t } = useTranslation();
  const slots = <Slots m={m} raceIdOf={raceIdOf} startTimes={startTimes} />;
  return (
    // 行を押すと図でその号機の線が太く濃くなる（出番のレースへのリンクは今までどおり開く）。キーボードは号機のボタン
    <tr data-testid="venue-meet-motors-row" className={picked ? "vmm-row-picked" : undefined} onClick={(e) => !e.target.closest("a") && onPick(m.motor)}>
      <td className="vmm-motor">
        <button type="button" className="vmm-motor-btn" aria-pressed={picked} aria-label={t("venueMeetMotors.pickRow", { motor: t("analysis.motor.genTrend.motorNo", { n: m.motor }) })}>
          {m.motor}
        </button>
      </td>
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

function MotorTable({ data, meet, venueCode, today, startTimes, picked, onPick }) {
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
          {rows.map((m) => <MotorRow key={m.motor} m={m} raceIdOf={raceIdOf} startTimes={startTimes} picked={picked === m.motor} onPick={onPick} />)}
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

export default function VenueMeetMotorsSection({ venueCode, today, startTimes }) {
  const { t } = useTranslation();
  const [ref, near] = useNear();
  const { failed, meet, data, retry } = useMeetMotors(venueCode, today, near);
  // 図で線を太く濃くする号機（表の行・右端の札で選び、もう一度押すと外す）
  const [picked, setPicked] = useState(null);
  const onPick = (motor) => setPicked((p) => (p === motor ? null : motor));
  // 表の行で選んだとき、図の頭が画面に入っていなければ図の頭まで送る（375px は図が表の約900px下。入っていれば動かさない）
  const onPickRow = (motor) => {
    const selecting = picked !== motor;
    onPick(motor);
    if (!selecting) return;
    requestAnimationFrame(() => {
      const head = document.getElementById("venue-meet-motors-trend");
      const top = head?.getBoundingClientRect().top;
      if (top != null && (top < 0 || top > window.innerHeight * 0.85)) head.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  };

  // 図に描く号機: 選んだ機、無ければ表の1行目（既定の表の先頭）
  const shown = picked ?? (data?.state === "ok" ? tableRows(new Map(data.motors.map((m) => [m.motor, m])))[0]?.motor : null);
  if (meet === null) return <RankingLine venueCode={venueCode} />;
  let body = <p className="vmm-loading">{t("venueMeetMotors.loading")}</p>;
  if (failed) {
    body = <InlineFetchError message={t("venueMeetMotors.fetchError")} onRetry={retry} />;
  } else if (data && (data.state !== "ok" || !hasEnoughMotors(new Map(data.motors.map((m) => [m.motor, m]))))) {
    body = <RankingLine venueCode={venueCode} reason="fewRuns" />;
  } else if (data) {
    body = (
      <>
        {/* PC の会場ページ（1440px 以上、pc-zero 3/5）では表と推移の図を横に並べる（VenueRaceListPage.css の .venue-pc） */}
        <div className="vmm-pair">
          <div>
            <MotorTable data={data} meet={meet} venueCode={venueCode} today={today} startTimes={startTimes} picked={shown} onPick={onPickRow} />
          </div>
          <div>
            <VenueMeetMotorsTrend data={data} shown={shown} picked={picked} onPick={onPick} />
          </div>
        </div>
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
