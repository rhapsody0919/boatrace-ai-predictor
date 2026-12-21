/**
 * VenueDayWaterCard - 会場ページの「この日の水面傾向」（会場の特徴のレーン、オーナー承認 2026-12-05「この形で進めて」）
 *
 * 上から4段: (1) 今（最後に観測した直前情報の風と波）(2) 1R〜12R の帯（風・波・1着。VenueDayStrip）(3) 数字3つ（1号艇の1着・万舟・
 * 3連単の平均配当）(4) 会場の特徴の風の表（#wind）へのリンク。モックは side-session-notes の venue-today-wx/。
 * 結果タブは今までの VenueDaySummaryCard のまま（承認は会場ページの形。窓口 2026-12-06）。
 * 次のレースの直前に差し込むとき（collapsible）は、今までどおり見出しと要約1行に畳む（venue-next-race.spec.js）。
 * 直前情報の前・開催の無い日は (1)(2) を出さない。結果も直前情報も無ければカードごと出さない
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "../race/TermHintButton";
import CollapsibleSection from "./CollapsibleSection";
import { TechniqueBreakdown, CourseWinBreakdown } from "../race/VenueDaySummaryCardParts";
import { getVenueDaySummary } from "../../services/venueQueries2.js";
import { getVenueDayConditions } from "../../services/venueQueries3.js";
import { latestVenueCondition } from "../../pure/latestVenueCondition.js";
import { boat1WinsOf, venueDayStrip, windKindOf, winnersOf } from "../../pure/venueDayStrip.js";
import { VENUE_WIND_SECTION_ID } from "../../pure/venueWindRows.js";
import { formatObservedTime } from "../../utils/weatherInfo.js";
import VenueDayStrip, { WindMark } from "./VenueDayStrip";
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

// 今日（JST）の日付。過去の日のページでは「今」と言わない（ファン評価 12/6）
const todayJst = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());

function Now({ latest, venueCode, date }) {
  const { t } = useTranslation();
  const isNow = date === todayJst() && !latest.isLastRace;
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
          {t(isNow ? "venueDayWater.at" : "venueDayWater.atLast", { race: latest.raceNumber, time: time ?? "" })}
        </p>
      </div>
    </div>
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
    <div className="vdw-tiles-wrap">
      <button type="button" className="vdw-tiles" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="venue-day-water-tiles">
        {tiles.map(([value, key]) => (
          <span key={key} className="vdw-tile">
            <b>{value}</b>
            <span>{t(`venueDayWater.tile.${key}`)}</span>
          </span>
        ))}
        <span className="vdw-sub vdw-tiles__more">{t("venueDaySummary.breakdownToggle")} {open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className="vdw-detail">
          <TechniqueBreakdown summary={summary} />
          <CourseWinBreakdown summary={summary} />
        </div>
      )}
    </div>
  );
}

// (1) 今・(2) 1R〜12R の帯・(3) 数字・(4) リンク。直前情報が無ければ何も出さない
function Weather({ latest, conditions, summary, venueCode, date }) {
  const { t } = useTranslation();
  if (!latest) return null;
  const { sector } = latest;
  const raceNumbers = Array.from({ length: Math.max(12, ...conditions.map((c) => c.raceNumber)) }, (_, i) => i + 1);
  const strip = venueDayStrip({ raceNumbers, conditions, winners: winnersOf(summary.byRace), venueCode });
  return (
    <>
      <Now latest={latest} venueCode={venueCode} date={date} />
      {/* 広い幅（カードが 760px 以上）では、帯を左いっぱいに伸ばし、数字3つを右の列へ置く（右が空いた、オーナー 12/15）。狭い幅は縦に積む */}
      <div className="vdw-body">
        <VenueDayStrip strip={strip} current={latest.raceNumber} />
        {summary.raceCount > 0 && <Tiles summary={summary} />}
      </div>
      {sector && (
        <a className="vdw-go" href={`#${VENUE_WIND_SECTION_ID}`} data-testid="venue-day-water-link">
          <span>{t("venueDayWater.link", { bin: t(`weatherInEscape.bins.${sector}`), sub: t(sector === "calm_cross" ? "venueDayWater.calmSub" : `weatherInEscape.binSubs.${sector}`) })}</span>
          <span aria-hidden="true">›</span>
        </a>
      )}
    </>
  );
}

// 畳むときは見出しが summary にあるので、中の見出しは出さない（「?」は中身の頭の行に置く）
// 畳まない形は見出しの下に要約の1文（畳んだときと同じ。旧カードと同じ印 vds-lede、race-detail-basic-1.spec.js が見る）
function Head({ collapsible, teaser }) {
  const { t } = useTranslation();
  if (collapsible) {
    return (
      <p className="vdw-sub vdw-hint-row">
        <TermHintButton termKey="venueDayWater" />
      </p>
    );
  }
  return [
    <h3 key="title" className="vdw-title">
      {t("venueDaySummary.title")}
      <TermHintButton termKey="venueDayWater" />
    </h3>,
    <p key="lede" className="vds-lede">{teaser}</p>,
  ];
}

// 畳んだ要約の1行: 確定の数と1号艇の1着、今の風（押さずに今の風が分かる。ファン評価 12/6）
function teaserOf(t, summary, latest, venueCode) {
  const kind = latest && windKindOf(venueCode, latest.windDirection, latest.windSpeed);
  const now = kind ? `${t(`venueDayWater.kind.${kind}`)}${latest.windSpeed != null ? ` ${latest.windSpeed}m` : ""}` : null;
  const result = summary.raceCount > 0
    ? t("venueDayWater.teaser", { n: summary.raceCount, wins: boat1WinsOf(summary.byRace).wins })
    : t("venueDayWater.teaserWaiting");
  return [result, now].filter(Boolean).join(t("listSeparator"));
}

// 次のレースの直前に畳んで差し込むときの、取得中の形（畳んだ見出しの行と同じ高さ）。取得を待って何も出さないと、着いた
// 後にカードが現れて次のレースの目印が約74px 下へずれる（節の帯の is-pending と同じ直し、ファン評価 #3975）
function PendingHead() {
  const { t } = useTranslation();
  return (
    <section className="vds-card vdw-card is-collapsible is-pending" aria-hidden="true" data-testid="venue-day-water-card-pending">
      <div className="collapsible-section">
        <div className="collapsible-section__summary">
          <span className="vdw-collapsed-head">
            <h3 className="vdw-title">{t("venueDaySummary.title")}</h3>
            <span className="vdw-sub">{t("venueDaySummary.loading")}</span>
          </span>
        </div>
      </div>
    </section>
  );
}

// 一覧の上（全てのレースが終わった本日・過去の日）に開いて置くときの、取得中の形。何も出さないと、着いた後に
// 375px で約490px のカードが現れて、先に出ていた出走表の一覧を押し下げた（GSC のモバイルの CLS 不良、2026-12-09 に本番で 0.14）。
// 高さは CSS（.vdw-card.is-pending-full）で先に取る。中身が空の枠だけだと見えるので、PendingHead と同じ題と「読み込み中」を頭に置く
function PendingFull() {
  const { t } = useTranslation();
  return (
    <section className="vds-card vdw-card is-pending-full" aria-busy="true" data-testid="venue-day-water-card-pending-full">
      <h3 className="vdw-title">{t("venueDaySummary.title")}</h3>
      <p className="vdw-sub">{t("venueDaySummary.loading")}</p>
    </section>
  );
}

export default function VenueDayWaterCard({ venueCode, date, collapsible = false }) {
  const { t } = useTranslation();
  const { data, failed, retry } = useDay(venueCode, date);
  if (failed) {
    return (
      <section className="vds-card vdw-card">
        <h3 className="vdw-title">{t("venueDaySummary.title")}</h3>
        <InlineFetchError onRetry={retry} />
      </section>
    );
  }
  if (!data) return collapsible ? <PendingHead /> : <PendingFull />;
  const { summary } = data;
  const conditionsFailed = data.conditions === null;
  const conditions = data.conditions ?? [];
  const latest = latestVenueCondition(conditions, venueCode);
  if (!latest && !(summary.raceCount > 0) && !conditionsFailed) return null;
  const teaser = teaserOf(t, summary, latest, venueCode);
  return (
    // vds-card は「この日の水面傾向」の共通の印（結果タブと会場ページの両方に出ることを e2e/smoke/race-detail-basic-1.spec.js が見る）
    <section className={`vds-card vdw-card${collapsible ? " is-collapsible" : ""}`} data-testid="venue-day-water-card">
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
        <Head collapsible={collapsible} teaser={teaser} />
        {conditionsFailed && <InlineFetchError onRetry={retry} />}
        <Weather latest={latest} conditions={conditions} summary={summary} venueCode={venueCode} date={date} />
        {!latest && summary.raceCount > 0 && <Tiles summary={summary} />}
      </CollapsibleSection>
    </section>
  );
}
