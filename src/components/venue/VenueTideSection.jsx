/**
 * VenueTideSection - 会場の特徴のカードの「水面」の下の小見出し「潮と成績」（3版のモック、オーナー承認 2026-12-04）
 *
 * 干満差のある12会場だけ。まくりで決まった割合と1コースの1着率を、全体・上げ潮・下げ潮で並べる。
 * 数字は静的な JSON（public/data/tide-venue-stats.json、scripts/analysis/tide-effect/tide-venue-stats.mjs が作る）。
 * 太字は台本の判定（そろえても偶然の幅を超え、2024年以降も同じ向き）をそのまま使う。色の良し悪しは付けない（棒は灰）。
 * 読めなければ InlineFetchError（「データなし」にしない）。/venue は TRANSLATED_PATHS 対象のため文言は i18n
 * 本日のページだけ、見出しの下に「今日の潮」の1行（tide_station_daily の推算と締切の時刻。行が無ければ出さない）
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "../race/TermHintButton";
import { TIDE_STATIONS } from "../../data/tideStations";
import { tideVenueView, barScaleMax, signedPt, todayTide } from "../../pure/tideVenueView";
import { fromStationDailyRow } from "../../pure/tide";
import { getTideStationDays } from "../../services/venueQueries3";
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

function useTideDays(stationCode, date) {
  const [state, setState] = useState({ rows: null, failed: false });
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    if (!stationCode || !date) return undefined;
    let alive = true;
    getTideStationDays(stationCode, date)
      .then((rows) => alive && setState({ rows, failed: false }))
      .catch(() => alive && setState({ rows: null, failed: true }));
    return () => {
      alive = false;
    };
  }, [stationCode, date, reloadKey]);
  const retry = () => {
    setState({ rows: null, failed: false });
    setReloadKey((k) => k + 1);
  };
  return { ...state, retry };
}

// 今日の潮（推算）: 締切の最初〜最後に入る満潮・干潮と、締切が上げ潮・下げ潮になる時間帯を時刻の順に。
// 上げ潮だけを出すと、すぐ下の太字の差と合わせて狙い目の推奨に読めるので、下げ潮も同じ形で並べる（取りまとめ 12/4）
function TodayTide({ station, today }) {
  const { t } = useTranslation();
  const { rows, failed, retry } = useTideDays(station.code, today?.date);
  if (!today) return null;
  if (failed) return <InlineFetchError message={t("venueCharacteristics.tide.fetchError")} onRetry={retry} />;
  if (!rows) return null;
  const day = fromStationDailyRow(rows.find((r) => r.tide_date === today.date));
  const next = fromStationDailyRow(rows.find((r) => r.tide_date > today.date));
  const v = todayTide(day, next, today.startClocks);
  if (!v || (v.events.length === 0 && v.windows.length === 0)) return null;
  const tt = (k, o) => t(`venueCharacteristics.tide.${k}`, o);
  const events = v.events.map((e) => tt(e.kind, { clock: e.clock })).join(tt("separator"));
  const windows = v.windows.map((w) => tt(`${w.phase}Window`, w)).join(tt("windowSeparator"));
  return (
    <p className="venue-tide-today" data-testid="venue-tide-today">
      {tt("todayLead")}
      {v.events.length > 0 && tt("todayEvents", { events })}
      {v.windows.length > 0 && tt("todayWindows", { windows })}
    </p>
  );
}

// そろえた差（そのまま・レース番号・月・1号艇の強さをそろえた後・2024年以降）は折りたたみの中（ファン評価 12/4: 8組の数字が初見で読めない）
function AdjustedNote({ note }) {
  const { t } = useTranslation();
  const tt = (k, o) => t(`venueCharacteristics.tide.${k}`, o);
  return (
    <details className="venue-tide-note venue-tide-adjusted" data-testid="venue-tide-adjusted">
      <summary>{tt("noteAdjSummary")}</summary>
      <span className="venue-tide-adjusted__line">{tt("noteAdjHead")}</span>
      {/* 並びは棒と同じ（まくり → 1コース）、指標ごとに1行 */}
      <span className="venue-tide-adjusted__line">{tt("noteAdjMk", note).trim()}</span>
      <span className="venue-tide-adjusted__line">{tt("noteAdjC1", note).trim()}</span>
    </details>
  );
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

export default function VenueTideSection({ venueCode, today = null }) {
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
      <TodayTide station={station} today={today} />
      {/* 予想の材料の一文は今日の潮の直後（棒の下だと、今日のレースへ当てはめる読みを打ち消せない。ファン評価 12/4） */}
      <p className="venue-tide-note" data-testid="venue-tide-auc">
        {t(view.aucMeasured ? "venueCharacteristics.tide.aucMeasured" : "venueCharacteristics.tide.aucUnmeasured")}
      </p>
      {view.metrics.map((m) => (
        <Metric key={m.key} metric={m} />
      ))}
      <AdjustedNote note={view.note} />
      <p className="venue-tide-note">{t("venueCharacteristics.tide.note2")}</p>
      <Source station={station.name} />
    </div>
  );
}
