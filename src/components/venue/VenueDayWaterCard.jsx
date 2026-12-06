/**
 * VenueDayWaterCard - 会場ページの「この日の水面傾向」（会場の特徴のレーン、オーナー承認 2026-12-05「この形で進めて」）
 *
 * 上から4段: (1) 今（最後に観測した直前情報の風と波）(2) 1R〜12R の帯（風・波・1着）(3) 数字3つ（1号艇の1着・万舟・3連単の平均配当）
 * (4) 会場の特徴の風の表（#wind）へのリンク。モックは side-session-notes の venue-today-wx/。
 * 結果タブは今までの VenueDaySummaryCard のまま（承認は会場ページの形。窓口 2026-12-06）。
 * 次のレースの直前に差し込むとき（collapsible）は、今までどおり見出しと要約1行に畳む（venue-next-race.spec.js）。
 * 直前情報の前・開催の無い日は (1)(2) を出さない。結果も直前情報も無ければカードごと出さない
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "../race/TermHintButton";
import BoatBadge from "../race/BoatBadge";
import CollapsibleSection from "./CollapsibleSection";
import { TechniqueBreakdown, CourseWinBreakdown } from "../race/VenueDaySummaryCardParts";
import { getVenueDaySummary } from "../../services/venueQueries2.js";
import { getVenueDayConditions } from "../../services/venueQueries3.js";
import { latestVenueCondition } from "../../pure/latestVenueCondition.js";
import { boat1WinsOf, venueDayStrip, windKindOf, winnersOf } from "../../pure/venueDayStrip.js";
import { VENUE_WIND_SECTION_ID } from "../../pure/venueWindRows.js";
import { formatObservedTime } from "../../utils/weatherInfo.js";
import "./VenueDayWaterCard.css";

// 結果（getVenueDaySummary）と直前情報（getVenueDayConditions）を別に取る。直前情報だけの失敗は「今」と帯の所で出し、
// 結果の数字と要約の1行は出す（片方の失敗でカードごと隠さない）。conditions は失敗なら null
function useDay(venueCode, date) {
  const [state, setState] = useState({ key: null, data: null, failed: false });
  const [reloadKey, setReloadKey] = useState(0);
  const key = `${venueCode}-${date}-${reloadKey}`;
  useEffect(() => {
    let alive = true;
    const conditions = getVenueDayConditions(venueCode, date).catch((err) => {
      console.error("この日の水面傾向（直前情報）の取得エラー:", err?.message ?? String(err));
      return null;
    });
    Promise.all([getVenueDaySummary(venueCode, date), conditions])
      .then(([summary, rows]) => {
        if (summary?.fetchFailed) throw new Error("この日の水面傾向の取得に失敗（環境変数）");
        if (alive) setState({ key, data: { summary, conditions: rows }, failed: false });
      })
      .catch((err) => {
        console.error("この日の水面傾向の取得エラー:", err?.message ?? String(err));
        if (alive) setState({ key, data: null, failed: true });
      });
    return () => {
      alive = false;
    };
  }, [venueCode, date, key]);
  return { ...(state.key === key ? state : { data: null, failed: false }), retry: () => setReloadKey((k) => k + 1) };
}

// 矢印（追い風は右、向かい風は左、横風は上、無風は点）。色は文字の色
const ARROW = { tail: "M2 6h13m0 0l-4-4m4 4l-4 4", head: "M16 6H3m0 0l4-4m-4 4l4 4", cross: "M9 11V1m0 0L5 5m4-4l4 4" };
function WindMark({ kind, size = 18 }) {
  if (kind === "calm") return <span className="vdw-calm" aria-hidden="true">●</span>;
  if (!ARROW[kind]) return null;
  return (
    <svg width={size} height={(size * 2) / 3} viewBox="0 0 18 12" aria-hidden="true">
      <path d={ARROW[kind]} stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

function Now({ latest, venueCode }) {
  const { t } = useTranslation();
  const kind = windKindOf(venueCode, latest.windDirection, latest.windSpeed);
  const time = formatObservedTime(latest.observedAt);
  return (
    <div className="vdw-now" data-testid="venue-day-water-now">
      <span className="vdw-now__mark"><WindMark kind={kind} size={24} /></span>
      <div>
        <p className="vdw-now__main">
          {kind && <b>{t(`venueDayWater.kind.${kind}`)}{latest.windSpeed != null && ` ${latest.windSpeed}m`}</b>}
          {latest.waveHeight != null && <span>{t("venueDayWater.wave", { cm: latest.waveHeight })}</span>}
        </p>
        <p className="vdw-sub">
          {t(latest.isLastRace ? "venueDayWater.atLast" : "venueDayWater.at", { race: latest.raceNumber, time: time ?? "" })}
        </p>
      </div>
    </div>
  );
}

function Strip({ strip, current }) {
  const { t } = useTranslation();
  const dot = <span className="vdw-dot">·</span>;
  const cell = (c, body) => (
    <div key={c.raceNumber} className={c.raceNumber === current ? "is-current" : undefined}>{body}</div>
  );
  return (
    <>
      <div className="vdw-strip" style={{ "--vdw-cols": strip.length }} data-testid="venue-day-water-strip">
        <div />
        {strip.map((c) => cell(c, <span className="vdw-sub">{c.raceNumber}R</span>))}
        <div className="vdw-strip__label">{t("venueDayWater.rowWind")}</div>
        {strip.map((c) => cell(c, c.wind ? <span className="vdw-wind"><WindMark kind={c.wind.kind} /><b>{c.wind.speed ?? ""}</b></span> : dot))}
        <div className="vdw-strip__label">{t("venueDayWater.rowWave")}</div>
        {strip.map((c) => cell(c, c.wave ? <span className="vdw-wave"><i style={{ height: `${Math.max(2, c.wave.barHeight * 20)}px` }} /><b>{c.wave.cm}</b></span> : dot))}
        <div className="vdw-strip__label">{t("venueDayWater.rowWinner")}</div>
        {strip.map((c) => cell(c, c.winner ? <BoatBadge n={c.winner} size="xs" /> : dot))}
      </div>
      <p className="vdw-sub vdw-legend">{t("venueDayWater.legend")}</p>
    </>
  );
}

function Tiles({ summary }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const b1 = boat1WinsOf(summary.byRace);
  const manshu = summary.manshuRate == null ? null : Math.round((summary.manshuRate * summary.payoutCount) / 100);
  const tiles = [
    [`${b1.wins}/${b1.races}`, "boat1"],
    [manshu == null ? "—" : `${manshu}/${summary.payoutCount}`, "manshu"],
    [summary.avgPayout == null ? "—" : `¥${Math.round(summary.avgPayout).toLocaleString()}`, "avgPayout"],
  ];
  return (
    <>
      <button type="button" className="vdw-tiles" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="venue-day-water-tiles">
        {tiles.map(([value, key]) => (
          <span key={key} className="vdw-tile">
            <b>{value}</b>
            <span>{t(`venueDayWater.tile.${key}`)}</span>
          </span>
        ))}
      </button>
      {open && (
        <div className="vdw-detail">
          <TechniqueBreakdown summary={summary} />
          <CourseWinBreakdown summary={summary} />
        </div>
      )}
    </>
  );
}

// (1) 今・(2) 帯・(4) リンク。直前情報が無ければ何も出さない
function Weather({ latest, conditions, summary, venueCode }) {
  const { t } = useTranslation();
  if (!latest) return null;
  const raceNumbers = Array.from({ length: Math.max(12, ...conditions.map((c) => c.raceNumber)) }, (_, i) => i + 1);
  const strip = venueDayStrip({ raceNumbers, conditions, winners: winnersOf(summary.byRace), venueCode });
  const kind = windKindOf(venueCode, latest.windDirection, latest.windSpeed);
  return (
    <>
      <Now latest={latest} venueCode={venueCode} />
      <Strip strip={strip} current={latest.raceNumber} />
      {summary.raceCount > 0 && <Tiles summary={summary} />}
      {kind && latest.windSpeed != null && (
        <a className="vdw-go" href={`#${VENUE_WIND_SECTION_ID}`} data-testid="venue-day-water-link">
          <span>{t("venueDayWater.link", { kind: t(`venueDayWater.kind.${kind}`), speed: latest.windSpeed })}</span>
          <span aria-hidden="true">›</span>
        </a>
      )}
    </>
  );
}

// 畳むときは見出しが summary にあるので、中の見出しは出さない（「?」は中身の頭の行に置く）
function Head({ collapsible }) {
  const { t } = useTranslation();
  if (collapsible) {
    return (
      <p className="vdw-sub vdw-hint-row">
        <TermHintButton termKey="venueDayWater" />
      </p>
    );
  }
  return (
    <h3 className="vdw-title">
      {t("venueDaySummary.title")}
      <TermHintButton termKey="venueDayWater" />
    </h3>
  );
}

export default function VenueDayWaterCard({ venueCode, date, collapsible = false }) {
  const { t } = useTranslation();
  const { data, failed, retry } = useDay(venueCode, date);
  if (failed) {
    return (
      <section className="vdw-card">
        <h3 className="vdw-title">{t("venueDaySummary.title")}</h3>
        <InlineFetchError onRetry={retry} />
      </section>
    );
  }
  if (!data) return null;
  const { summary } = data;
  const conditionsFailed = data.conditions === null;
  const conditions = data.conditions ?? [];
  const latest = latestVenueCondition(conditions, venueCode);
  if (!latest && !(summary.raceCount > 0) && !conditionsFailed) return null;
  const teaser = t("venueDayWater.teaser", { n: summary.raceCount, wins: boat1WinsOf(summary.byRace).wins });
  return (
    <section className={`vdw-card${collapsible ? " is-collapsible" : ""}`} data-testid="venue-day-water-card">
      <CollapsibleSection
        collapsible={collapsible}
        storageKey="venueDaySummary"
        summary={
          <span className="vdw-collapsed-head">
            <h3 className="vdw-title">{t("venueDaySummary.title")}</h3>
            <span className="vdw-sub" data-testid="venue-day-summary-teaser">{teaser}</span>
          </span>
        }
      >
        <Head collapsible={collapsible} />
        {conditionsFailed && <InlineFetchError onRetry={retry} />}
        <Weather latest={latest} conditions={conditions} summary={summary} venueCode={venueCode} />
        {!latest && summary.raceCount > 0 && <Tiles summary={summary} />}
      </CollapsibleSection>
    </section>
  );
}
