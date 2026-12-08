/**
 * VenueWindSection - 会場の特徴のカードの「風の向きと強さで、1コースの1着率は変わる？」（id="wind"）
 *
 * 会場の特徴のレーン（オーナー承認 2026-12-05、モック .gp-mock/venue-feature.html）。風の区分ごとの1コースの1着率を、
 * 会場の平均との差の棒（CompareBar）で並べる。値は分析ツールと同じ静的な JSON（/data/weather-in-escape.json）。
 * 読めなければ InlineFetchError（「データなし」にしない）。/venue は TRANSLATED_PATHS 対象のため文言は i18n
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "../race/TermHintButton";
import CompareBar from "../dataDisplay/CompareBar";
import { venueWindRows, venueWaveRows, venueWindCompass, VENUE_WIND_SECTION_ID } from "../../pure/venueWindRows";
import { venueWindToday } from "../../pure/venueWindToday.js";
import { getVenueDayConditions } from "../../services/venueQueries3.js";
import { latestVenueCondition } from "../../pure/latestVenueCondition.js";

// 波の小見出しの id（/venue/<code>#wave）
const VENUE_WAVE_SECTION_ID = "wave";

const DATA_URL = "/data/weather-in-escape.json";
// 棒の端（±pt）。モックの軸と同じ
const RANGE = 15;

function useWindStats() {
  const [state, setState] = useState({ data: null, failed: false });
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let alive = true;
    fetch(DATA_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`風と1コースの1着率の JSON を読めない（HTTP ${res.status}）`);
        return res.json();
      })
      .then((data) => alive && setState({ data, failed: false }))
      .catch(() => alive && setState({ data: null, failed: true }));
    return () => {
      alive = false;
    };
  }, [reloadKey]);
  const retry = () => {
    setState({ data: null, failed: false });
    setReloadKey((k) => k + 1);
  };
  return { ...state, retry };
}

/**
 * 今日の最後の直前情報（「この日の水面傾向」と同じ getVenueDayConditions。2分のキャッシュで同じ取得を使い回す）（latestVenueCondition）を読む
 * date は本日のページだけ渡る（過去の日・明日のページは null で、取得もせず今日の1行も行の印も出さない。ファン評価 12/6 の P2）
 * @returns {{ latest: object|null, failed: boolean, retry: () => void }}
 */
function useTodayCondition(venueCode, date) {
  const [state, setState] = useState({ key: null, latest: null, failed: false });
  const [reloadKey, setReloadKey] = useState(0);
  const key = `${venueCode}-${reloadKey}`;
  useEffect(() => {
    if (!date) return undefined;
    let alive = true;
    getVenueDayConditions(venueCode, date)
      .then((rows) => alive && setState({ key, latest: latestVenueCondition(rows, venueCode), failed: false }))
      .catch((err) => {
        console.error("今日の風（直前情報）の取得エラー:", err?.message ?? String(err));
        if (alive) setState({ key, latest: null, failed: true });
      });
    return () => {
      alive = false;
    };
  }, [venueCode, date, key]);
  const current = date && state.key === key ? state : { latest: null, failed: false };
  return { ...current, retry: () => setReloadKey((k) => k + 1) };
}

// 表の上の1行の値（比べる相手＝会場の平均）
const summaryOf = (view, venue) => ({ venue, rate: view.venueRate.toFixed(1) });

// 「?」の頭の「集計期間」の行（期間・母数・上の表と期間が違うこと）
const hintPeriodOf = (t, view) =>
  t("venueCharacteristics.wind.hintPeriod", { ...view.period, n: view.venueN.toLocaleString() });

/** 札「今日」（今日の1行と表の今日の行に同じ物を付ける） */
function TodayTag() {
  const { t } = useTranslation();
  return <span className="venue-wind-today-tag">{t("venueCharacteristics.windToday.tag")}</span>;
}

/**
 * 風の表の行の直前に置く「今日の風」の1行（オーナー 2026-12-06「1行に絞る」・行の印は「この形でよい」）。
 * 区分の名・率は表の今日の行が持つので、向き・風速・方位・何R だけ。断りは表の下の脚注1つ（wind.footer）。
 * 直前情報の前・開催の無い日・区分が分からない日は出さない。取得の失敗は InlineFetchError（「データなし」にしない）
 */
function WindTodayLine({ condition, view, venueCode }) {
  const { t } = useTranslation();
  if (condition.failed) return <InlineFetchError onRetry={condition.retry} />;
  const today = venueWindToday(condition.latest, view, venueCode);
  if (!today) return null;
  const { kind, speed, compass, sector, raceNumber } = today;
  return (
    <p className="venue-wind-today" data-testid="venue-wind-today" data-sector={sector}>
      <TodayTag />
      {kind && t(`venueDayWater.kind.${kind}`)}
      {speed != null && kind !== "calm" && ` ${speed}m`}
      {compass && (
        <span className="venue-wind-today__soft">
          {t("venueCharacteristics.windToday.compass", { compass: t(`beforeInfo.windDirection.${compass}`) })}
        </span>
      )}
      <span className="venue-wind-today__at">{t("venueCharacteristics.windToday.at", { race: raceNumber })}</span>
    </p>
  );
}

const signed = (v) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v).toFixed(1)}`;

// 300レース未満は値を出さず、件数だけの行（分析ツールの HiddenVenueRow と同じ扱い）
function HiddenRow({ row, label, sub, testId, today = false }) {
  const { t } = useTranslation();
  return (
    <div className={`venue-wind-row is-hidden${today ? " is-today" : ""}`} data-testid={testId} data-bin={row.key} aria-current={today || undefined}>
      <div className="venue-wind-row__label">
        {label}
        {today && <TodayTag />}
        <small>{sub}</small>
      </div>
      <p className="venue-wind-note venue-wind-row__few">
        {t(row.n === 0 ? "venueCharacteristics.wave.none" : "weatherInEscape.tooFew")}
      </p>
    </div>
  );
}

// 風と波で同じ行（名前・件数・棒・率と差）。label と sub は呼ぶ側が訳す
// today: 今日の風の区分の行（地・左の線・「今日」の札）
function BinRow({ row, label, sub, testId, today = false }) {
  const { t } = useTranslation();
  if (row.hidden) return <HiddenRow row={row} label={label} sub={sub} testId={testId} today={today} />;
  return (
    <div className={`venue-wind-row${today ? " is-today" : ""}`} data-testid={testId} data-bin={row.key} aria-current={today || undefined}>
      <div className="venue-wind-row__label">
        {label}
        {today && <TodayTag />}
        <small>{sub}</small>
        {row.reference && <small>{t("venueCharacteristics.wind.reference")}</small>}
      </div>
      <div
        role="img"
        aria-label={t("weatherInEscape.barAria", { label, rate: row.rate.toFixed(1), diff: signed(row.diff) })}
      >
        <CompareBar diff={row.diff} dir={row.dir} range={RANGE} />
      </div>
      <div className="venue-wind-row__value">
        <strong>{row.rate.toFixed(1)}%</strong>
        <small>{t("venueCharacteristics.wind.diffPt", { diff: signed(row.diff) })}</small>
      </div>
    </div>
  );
}

// 波の高さの区分ごとの1コースの1着率（全レース。会場の特徴のレーン、オーナー承認 2026-12-05「波も残して進めて」）。
// 差の半分以上は風と重なる（6〜9cm の84%は風4m以上）ので、「波の効果」と言わない断りを表の上に置く（results.md §4）。
// 値を出せる区分が2つ未満の会場（江戸川・平和島・住之江）は出さない
function WaveRows({ data, venueCode, venue }) {
  const { t } = useTranslation();
  const view = venueWaveRows(data, venueCode);
  if (!view) return null;
  // 幅・ヘッダーの下の着地は風の表と同じ（venue-wind の CSS。同じ物差しで棒を比べる。ファン評価 12/6 の P1）
  return (
    <div className="venue-wind venue-wave" id={VENUE_WAVE_SECTION_ID} data-testid="venue-wave-section">
      <h3 className="venue-characteristics-subtitle">
        {t("venueCharacteristics.wave.title")}
        {/* 表を出さない会場では、表の読み方の「?」を出さない（ファン評価 12/6） */}
        {!view.omitted && <TermHintButton termKey="venueWave" values={{ venue }} period={hintPeriodOf(t, view)} />}
      </h3>
      {view.omitted ? (
        <p className="venue-wind-note" data-testid="venue-wave-omitted">
          {t("venueCharacteristics.wave.omitted", {
            venue,
            bin: t(`venueCharacteristics.wave.bins.${view.topKey}`),
            share: view.topShare.toFixed(1),
          })}
          {view.outsideN > 0 &&
            t("venueCharacteristics.wave.omittedOutside", {
              outside: view.outsideN.toLocaleString(),
              outsideShare: view.outsideShare.toFixed(1),
            })}
        </p>
      ) : (
        <WaveBody view={view} venue={venue} />
      )}
    </div>
  );
}

function WaveBody({ view, venue }) {
  const { t } = useTranslation();
  return (
    <>
      <p className="venue-wind-note" data-testid="venue-wave-period">{t("venueCharacteristics.wind.summary", summaryOf(view, venue))}</p>
      {view.rows.map((row) => (
        <BinRow
          key={row.key}
          row={row}
          label={t(`venueCharacteristics.wave.bins.${row.key}`)}
          sub={t("venueCharacteristics.wave.count", { n: row.n.toLocaleString() })}
          testId="venue-wave-row"
        />
      ))}
      <p className="venue-wind-note" data-testid="venue-wave-overlap">{t("venueCharacteristics.wave.footer")}</p>
    </>
  );
}

// date: 本日のページの日付（過去の日・明日は null）
export default function VenueWindSection({ venueCode, date = null }) {
  const { t } = useTranslation();
  const { data, failed, retry } = useWindStats();
  const condition = useTodayCondition(venueCode, date);
  if (failed) return <InlineFetchError message={t("weatherInEscape.fetchError")} onRetry={retry} />;
  const view = venueWindRows(data, venueCode);
  if (!view) return null;
  const venue = t(`venues.${venueCode}`);
  // 直前情報の風向（本当の方位）と区分の対応（ファン評価 12/6 の P1）
  const compass = venueWindCompass(venueCode);
  // 範囲の途中で改行させない（「向かい風は東／南東〜」と折れると別の方位に読める。ファン評価 2周目）。文字の間に WORD JOINER
  const arc = ({ from, to }) =>
    [...t("venueCharacteristics.wind.arc", { from: t(`beforeInfo.windDirection.${from}`), to: t(`beforeInfo.windDirection.${to}`) })].join("\u2060");
  return (
    <>
      <div className="venue-wind" id={VENUE_WIND_SECTION_ID} data-testid="venue-wind-section">
      <h3 className="venue-characteristics-subtitle">
        {t("venueCharacteristics.wind.title")}
        <TermHintButton termKey="venueWind" values={{ venue }} period={hintPeriodOf(t, view)} />
      </h3>
      {/* 表の上は比べる相手の値と直前情報の風向の範囲だけ。期間・母数・定義・読み方は「?」の中（オーナー 2026-12-06「文字が多すぎる」「集計期間は hover に」） */}
      <p className="venue-wind-note" data-testid="venue-wind-period">{t("venueCharacteristics.wind.summary", summaryOf(view, venue))}</p>
      {compass && (
        <p className="venue-wind-note" data-testid="venue-wind-compass">
          {t("venueCharacteristics.wind.compass", { venue, tail: arc(compass.tail), head: arc(compass.head) })}
        </p>
      )}
      <WindTodayLine condition={condition} view={view} venueCode={venueCode} />
      {view.rows.map((row) => (
        <BinRow
          key={row.key}
          row={row}
          label={t(`weatherInEscape.bins.${row.key}`)}
          sub={t(`venueCharacteristics.wind.binSubs.${row.key}`, { n: row.n.toLocaleString() })}
          testId="venue-wind-row"
          today={row.key === condition.latest?.sector}
        />
      ))}
      <p className="venue-wind-note">{t("venueCharacteristics.wind.footer")}</p>
      </div>
      {/* 波は #wind の外の兄弟（#wind の中の小見出しは風だけ） */}
      <WaveRows data={data} venueCode={venueCode} venue={venue} />
    </>
  );
}
