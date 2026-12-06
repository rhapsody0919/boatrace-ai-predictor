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
import VenueWindToday, { TodayTag } from "./VenueWindToday";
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

const todayJst = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());

/**
 * 今日の最後の直前情報（「この日の水面傾向」と同じ getVenueDayConditions。2分のキャッシュで同じ取得を使い回す）（latestVenueCondition）を読む
 * @returns {{ latest: object|null, failed: boolean, retry: () => void }}
 */
function useTodayCondition(venueCode) {
  const [state, setState] = useState({ key: null, latest: null, failed: false });
  const [reloadKey, setReloadKey] = useState(0);
  const key = `${venueCode}-${reloadKey}`;
  useEffect(() => {
    let alive = true;
    getVenueDayConditions(venueCode, todayJst())
      .then((rows) => alive && setState({ key, latest: latestVenueCondition(rows, venueCode), failed: false }))
      .catch((err) => {
        console.error("今日の風（直前情報）の取得エラー:", err?.message ?? String(err));
        if (alive) setState({ key, latest: null, failed: true });
      });
    return () => {
      alive = false;
    };
  }, [venueCode, key]);
  const current = state.key === key ? state : { latest: null, failed: false };
  return { ...current, retry: () => setReloadKey((k) => k + 1) };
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
// today: 今日の風の区分の行（地・左の線・「今日」の札。見本 v3）
function BinRow({ row, label, sub, testId, today = false }) {
  const { t } = useTranslation();
  if (row.hidden) return <HiddenRow row={row} label={label} sub={sub} testId={testId} today={today} />;
  return (
    <div className={`venue-wind-row${today ? " is-today" : ""}`} data-testid={testId} data-bin={row.key} aria-current={today || undefined}>
      <div className="venue-wind-row__label">
        {label}
        {today && <TodayTag />}
        <small>{sub}</small>
        {row.reference && <small>{t("weatherInEscape.reference")}</small>}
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
function WaveRows({ data, venueCode, venue, period }) {
  const { t } = useTranslation();
  const view = venueWaveRows(data, venueCode);
  if (!view) return null;
  // 幅・ヘッダーの下の着地は風の表と同じ（venue-wind の CSS。同じ物差しで棒を比べる。ファン評価 12/6 の P1）
  return (
    <div className="venue-wind venue-wave" id={VENUE_WAVE_SECTION_ID} data-testid="venue-wave-section">
      <h3 className="venue-characteristics-subtitle">
        {t("venueCharacteristics.wave.title")}
        {/* 表を出さない会場では、表の読み方の「?」を出さない（ファン評価 12/6） */}
        {!view.omitted && <TermHintButton termKey="venueWave" values={{ venue }} period={period} />}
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
      <p className="venue-wind-note" data-testid="venue-wave-period">{t("venueCharacteristics.wave.period", view.period)}</p>
      <p className="venue-wind-note">{t("venueCharacteristics.wave.howto")}</p>
      <p className="venue-wind-note" data-testid="venue-wave-overlap">{t("venueCharacteristics.wave.overlap")}</p>
      <p className="venue-wind-note">
        {t("venueCharacteristics.wave.scale", { venue, rate: view.venueRate.toFixed(1), n: view.venueN.toLocaleString() })}
      </p>
      {view.rows.map((row) => (
        <BinRow
          key={row.key}
          row={row}
          label={t(`venueCharacteristics.wave.bins.${row.key}`)}
          sub={t("venueCharacteristics.wave.count", { n: row.n.toLocaleString() })}
          testId="venue-wave-row"
        />
      ))}
      <p className="venue-wind-note">{t("venueCharacteristics.wind.note")}</p>
    </>
  );
}

export default function VenueWindSection({ venueCode }) {
  const { t } = useTranslation();
  const { data, failed, retry } = useWindStats();
  const condition = useTodayCondition(venueCode);
  if (failed) return <InlineFetchError message={t("weatherInEscape.fetchError")} onRetry={retry} />;
  const view = venueWindRows(data, venueCode);
  if (!view) return null;
  const venue = t(`venues.${venueCode}`);
  const period = t("venueCharacteristics.tide.periodRange", view.period);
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
        <TermHintButton termKey="venueWind" values={{ venue }} period={period} />
      </h3>
      <VenueWindToday condition={condition} view={view} venueCode={venueCode} venue={venue} period={period} />
      {/* 期間は上の直近1年の表と違うので、見出しのすぐ下に出す（ファン評価 12/6 の P1: 同じカードで 61.0% と 62.6% が並ぶ） */}
      <p className="venue-wind-note" data-testid="venue-wind-period">
        {t("venueCharacteristics.wind.period", view.period)}
      </p>
      <p className="venue-wind-note">{t("weatherInEscape.diagram.caption")}</p>
      {compass && (
        <p className="venue-wind-note" data-testid="venue-wind-compass">
          {t("venueCharacteristics.wind.compass", { venue, tail: arc(compass.tail), head: arc(compass.head) })}
        </p>
      )}
      <p className="venue-wind-note">
        {t("venueCharacteristics.wind.scale", { venue, rate: view.venueRate.toFixed(1), n: view.venueN.toLocaleString() })}
      </p>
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
      <p className="venue-wind-note">{t("venueCharacteristics.wind.note")}</p>
      </div>
      {/* 波は #wind の外の兄弟（#wind の中の小見出しは風だけ） */}
      <WaveRows data={data} venueCode={venueCode} venue={venue} period={period} />
    </>
  );
}
