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
import { venueWindRows, venueWindCompass, VENUE_WIND_SECTION_ID } from "../../pure/venueWindRows";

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

const signed = (v) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v).toFixed(1)}`;

// 300レース未満は値を出さず、件数だけの行（分析ツールの HiddenVenueRow と同じ扱い）
function HiddenRow({ row, label }) {
  const { t } = useTranslation();
  return (
    <div className="venue-wind-row is-hidden" data-testid="venue-wind-row" data-bin={row.key}>
      <div className="venue-wind-row__label">
        {label}
        <small>{t(`venueCharacteristics.wind.binSubs.${row.key}`, { n: row.n.toLocaleString() })}</small>
      </div>
      <p className="venue-wind-note venue-wind-row__few">{t("weatherInEscape.tooFew")}</p>
    </div>
  );
}

function WindRow({ row }) {
  const { t } = useTranslation();
  const label = t(`weatherInEscape.bins.${row.key}`);
  if (row.hidden) return <HiddenRow row={row} label={label} />;
  return (
    <div className="venue-wind-row" data-testid="venue-wind-row" data-bin={row.key}>
      <div className="venue-wind-row__label">
        {label}
        <small>
          {t(`venueCharacteristics.wind.binSubs.${row.key}`, { n: row.n.toLocaleString() })}
        </small>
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

export default function VenueWindSection({ venueCode }) {
  const { t } = useTranslation();
  const { data, failed, retry } = useWindStats();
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
    <div className="venue-wind" id={VENUE_WIND_SECTION_ID} data-testid="venue-wind-section">
      <h3 className="venue-characteristics-subtitle">
        {t("venueCharacteristics.wind.title")}
        <TermHintButton termKey="venueWind" values={{ venue }} period={period} />
      </h3>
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
        <WindRow key={row.key} row={row} />
      ))}
      <p className="venue-wind-note">{t("venueCharacteristics.wind.note")}</p>
    </div>
  );
}
