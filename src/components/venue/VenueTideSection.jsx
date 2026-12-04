/**
 * VenueTideSection - 会場の特徴のカードの「水面」の下の小見出し「潮と成績」（3版のモック、オーナー承認 2026-12-04）
 *
 * 干満差のある12会場だけ。まくりで決まった割合と1コースの1着率を、全体・上げ潮・下げ潮で並べる。
 * 数字は静的な JSON（public/data/tide-venue-stats.json、scripts/analysis/tide-effect/tide-venue-stats.mjs が作る）。
 * 太字は台本の判定（そろえても偶然の幅を超え、2024年以降も同じ向き）をそのまま使う。色の良し悪しは付けない（棒は灰）。
 * 読めなければ InlineFetchError（「データなし」にしない）。/venue は TRANSLATED_PATHS 対象のため文言は i18n
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "../race/TermHintButton";
import { TIDE_STATIONS } from "../../data/tideStations";
import { tideVenueView, barScaleMax, signedPt } from "../../pure/tideVenueView";
import "./VenueTideSection.css";

const DATA_URL = "/data/tide-venue-stats.json";
const JMA_TIDE_PAGE = "https://www.data.jma.go.jp/kaiyou/db/tide/suisan/index.php";

function useTideStats(enabled) {
  const [state, setState] = useState({ data: null, failed: false });
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    fetch(DATA_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`潮と成績の JSON を読めない（HTTP ${res.status}）`);
        return res.json();
      })
      .then((data) => alive && setState({ data, failed: false }))
      .catch(() => alive && setState({ data: null, failed: true }));
    return () => {
      alive = false;
    };
  }, [enabled, reloadKey]);
  const retry = () => {
    setState({ data: null, failed: false });
    setReloadKey((k) => k + 1);
  };
  return { ...state, retry };
}

function Bar({ label, sub, rate, n, diff, bold, base, scale }) {
  const { t } = useTranslation();
  const pos = (v) => `${Math.min(100, (v / scale) * 100)}%`;
  const diffText = diff == null ? null : t("venueCharacteristics.tide.diffPt", { diff: signedPt(diff) });
  return (
    <div className={`venue-tide-row${bold ? " is-bold" : ""}`} data-testid="venue-tide-row">
      <div className="venue-tide-row__label">
        {label}
        {sub && <small>{sub}</small>}
      </div>
      <div
        className="venue-tide-track"
        role="img"
        aria-label={t("venueCharacteristics.tide.barAria", { label, rate: rate.toFixed(1), diff: signedPt(diff ?? 0), n: n.toLocaleString() })}
      >
        <span className="venue-tide-fill" style={{ width: pos(rate) }} />
        <span className="venue-tide-base" style={{ left: pos(base) }} />
      </div>
      <div className="venue-tide-row__value">
        <strong>{rate.toFixed(1)}%</strong>
        {diffText && <small className="venue-tide-diff">{diffText}</small>}
        <small className="venue-tide-count">{t("venueCharacteristics.tide.count", { n: n.toLocaleString() })}</small>
      </div>
    </div>
  );
}

function Metric({ metric }) {
  const { t } = useTranslation();
  const tt = (k, o) => t(`venueCharacteristics.tide.${k}`, o);
  const scale = barScaleMax(metric);
  return (
    <div className="venue-tide-metric" data-testid={`venue-tide-${metric.key}`}>
      <p className="venue-tide-metric__title">
        {tt(`metric.${metric.key}`)}
        <small className="venue-tide-metric__scale">{tt("metricScale", { max: scale })}</small>
      </p>
      <Bar label={tt("all")} sub={tt("allSub")} rate={metric.rate} n={metric.n} base={metric.rate} scale={scale} />
      {metric.rows.map((r) => (
        <Bar key={r.phase} label={tt(r.phase)} rate={r.rate} n={r.n} diff={r.diff} bold={r.bold} base={metric.rate} scale={scale} />
      ))}
    </div>
  );
}

function Source({ station }) {
  const { t } = useTranslation();
  const link = (
    <a href={JMA_TIDE_PAGE} target="_blank" rel="noopener noreferrer" className="venue-tide-url">
      {JMA_TIDE_PAGE}
    </a>
  );
  return (
    <p className="venue-tide-note" data-testid="venue-tide-source">
      {t("venueCharacteristics.tide.sourceLead", { station })} {link}
      {t("venueCharacteristics.tide.sourceMid")}
      {link}
      {t("venueCharacteristics.tide.sourceTail")}
    </p>
  );
}

export default function VenueTideSection({ venueCode }) {
  const { t } = useTranslation();
  const station = TIDE_STATIONS[Number(venueCode)];
  const { data, failed, retry } = useTideStats(Boolean(station));
  if (!station) return null;
  if (failed) return <InlineFetchError message={t("venueCharacteristics.tide.fetchError")} onRetry={retry} />;
  const view = tideVenueView(data, venueCode);
  if (!view) return null;
  return (
    <div className="venue-tide" data-testid="venue-tide-section">
      <h3 className="venue-characteristics-subtitle">
        {t("venueCharacteristics.tide.title", { from: view.period.from, to: view.period.to })}
        {/* 集計期間は「?」の頭（オーナーの決め 12/3）。上の決まり手・コース別の表（直近1年）と期間が違う断りも「?」の中 */}
        <TermHintButton
          termKey="venueTide"
          values={{ station: station.name }}
          period={t("venueCharacteristics.tide.periodRange", { from: view.period.from, to: view.period.to })}
        />
      </h3>
      {station.substitute && (
        <p className="venue-tide-note" data-testid="venue-tide-substitute">
          {t("venueCharacteristics.tide.substitute", { station: station.name })}
        </p>
      )}
      {view.metrics.map((m) => (
        <Metric key={m.key} metric={m} />
      ))}
      <p className="venue-tide-note" data-testid="venue-tide-auc">
        {t(view.aucMeasured ? "venueCharacteristics.tide.aucMeasured" : "venueCharacteristics.tide.aucUnmeasured")}
      </p>
      <p className="venue-tide-note">{t("venueCharacteristics.tide.note1", view.note)}</p>
      <p className="venue-tide-note">{t("venueCharacteristics.tide.note2")}</p>
      <Source station={station.name} />
    </div>
  );
}
