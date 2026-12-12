/**
 * 選手の成績比較の「今の値｜推移」の切り替えと、推移の中身（オーナー 2026-11-24 承認のモック改訂3）。
 * 推移は6艇の直近30走ごとの移動（src/pure/racerTrendSeries.js）。範囲（全国・当地）とグレードの絞り込みは
 * 今の値と同じものを使い、期間は使わない（推移そのものが期間を表すため）。
 * 勝率は公式の期別成績の段で出す（WinRateTrend）。
 */
import { useTranslation } from "react-i18next";
import BoatBadge from "../BoatBadge";
import InlineFetchError from "../../InlineFetchError";
import TrendChart from "./TrendChart";
import WinRateTrend from "./WinRateTrend";
import RacerMotorBand from "./RacerMotorBand";
import { ownMetricLabel } from "./format";
import { filterRecords, getRecentRaces } from "../../../pure/basicInfoStats.js";
import { TREND_METRICS, trendSeries } from "../../../pure/racerTrendSeries.js";
import { trendScaleOf } from "../../../pure/trendMetricScale.js";
import { useMinWidth } from "../../../hooks/useMinWidth";
import TrendLoading from "./TrendLoading";
import "./TrendChart.css";

// 今の値の題の指標名（定義の統一 §4.3 の1、E-5・E-5b）。期が公式以外（当サイトの集計）なら、4つの指標とも名前に期を出し、
// 勝率は札と同じ「1着率」と呼ぶ（勝率＝着順点の平均ではない）。平均ST は公式でも期を出す（公式の期別成績と自社の集計で名前を分ける）。
// 推移は期を選ばないので出さない
function nowMetricName(t, view, metric, period) {
  if (view !== "now" || !period) return t(`basicInfo.metrics.${metric}`);
  const periodName = t(`basicInfo.periods.${period}`);
  if (metric === "avgSt")
    return t("basicInfo.trend.avgStNamed", { period: periodName });
  if (period === "official") return t(`basicInfo.metrics.${metric}`);
  return t("basicInfo.trend.metricNamed", {
    metric: ownMetricLabel(t, metric),
    period: periodName,
  });
}

/**
 * 題の行（今の値／推移）。今の値と推移は縦に両方出す（オーナー 2026-12-12「時系列のグラフはデフォルトで表示」、
 * 2択の札はやめた）。今の値の題は .trc-head のまま（試験と見た目を保つ）、推移の題は同じ見た目の rbit-trend-head
 */
export function ViewHead({ view, metric, period = null, scope, grade }) {
  const { t } = useTranslation();
  if (view === "now")
    return (
      <div className="trc-head">
        <p className="trc-title">
          {t("basicInfo.trend.nowTitle", {
            metric: nowMetricName(t, view, metric, period),
          })}
        </p>
      </div>
    );
  return (
    <div className="rbit-trend-head">
      <p className="trc-title">{trendTitle(t, metric, scope, grade)}</p>
      {/* 勝率の推移は公式の期別成績で、上の会場・グレードの札が効かない。範囲を題の下に出す（ファン評価 12/12 P1） */}
      {metric === "winRate" && (
        <p className="rbit-trend-scope">{t("basicInfo.trend.winRatePeriod")}</p>
      )}
    </div>
  );
}

// 推移の題。勝率以外は会場・グレードの札が推移にも効くので、全国・全レース以外のときは範囲を題に入れる
// （棒だけでなく図も絞られていると分かるように。ファン評価 12/12 P1）。期間の札は推移に効かない
function trendTitle(t, metric, scope, grade) {
  const name = t(`basicInfo.metrics.${metric}`);
  if (metric === "winRate")
    return t("basicInfo.trend.winRateTitle", { metric: name });
  const filtered = scope && (scope !== "national" || grade !== "all");
  return t("basicInfo.trend.title", {
    metric: filtered
      ? t("basicInfo.trend.metricNamed", {
          metric: name,
          period: t("basicInfo.presetLabel", {
            scope: t(`basicInfo.scopes.${scope}`),
            grade: t(`basicInfo.grades.${grade}`),
          }),
        })
      : name,
  });
}

// 右端（最新）の値の字（図の右の札と同じ桁）
const endValue = (s, metric) =>
  s?.length ? s[s.length - 1].value.toFixed(metric === "avgSt" ? 2 : 1) : null;

function seriesOf({
  sortedPlayers,
  recordsOf,
  metric,
  scope,
  grade,
  venueCode,
}) {
  const out = new Map();
  for (const p of sortedPlayers) {
    const records = recordsOf(p.racerId);
    if (!Array.isArray(records)) continue;
    const scoped = filterRecords(records, {
      venueCode,
      scope,
      grade,
      period: "current",
    });
    // 点ごとにその走の中身（吹き出しで出す日付・会場・R・コース・着順・ST）を持たせる
    const runs = new Map(
      getRecentRaces(scoped, scoped.length).map((r) => [r.raceId, r]),
    );
    const s = trendSeries(scoped, metric).map((pt) => ({
      ...pt,
      run: runs.get(pt.raceId) ?? null,
    }));
    if (s.length > 0) out.set(p.number, s);
  }
  return out;
}

// 線の下の段（選んだ艇の節ごとのモーター、レーン B の after B）。取得は入口（RaceBasicInfoTab）が持ち、
// 取った走がこの図の選んだ艇の点と同じときだけ描く（艇を替えた直後の古い段を出さない）
function bandBelow(motorBand, sel) {
  if (!motorBand || !sel) return undefined;
  if (motorBand.raceIds.join(",") !== sel.map((p) => p.raceId).join(","))
    return undefined;
  return (g) => (
    <RacerMotorBand {...g} band={motorBand.band} failed={motorBand.failed} />
  );
}

// 平均ST の推移に、選んだ艇の公式の平均ST（今の公式の期の値）を破線で添える（R-19。racer-form-window.md の
// 「期の公式値を横線で添える」）。走ごとの30走の平均と、期の公式値を同じ物差しで見比べる。図の中は線だけにし、
// 何の線かは図のすぐ下の凡例に艇番つきで書く（図の中の札は選んだ艇の線に隠れた。visual-designer 11/27）
function officialLine(officialAvgSt, metric, boat, t) {
  if (metric !== "avgSt") return null;
  const v = officialAvgSt?.rows?.find((r) => r.boatNumber === boat)?.avgSt;
  const period = officialAvgSt?.period;
  if (v == null || !period) return null;
  const ym = (d) => `${d.slice(2, 4)}/${d.slice(5, 7)}`;
  return {
    boat,
    value: Number(v),
    label: t("basicInfo.trend.officialStLine", {
      value: Number(v).toFixed(2),
      from: ym(period.calcFrom),
      to: ym(period.calcTo),
    }),
  };
}

function OfficialLine({ line, y, W, pad }) {
  const ly = y(line.value);
  return (
    <line
      x1={pad.l}
      x2={W - pad.r}
      y1={ly}
      y2={ly}
      className="trc-official-line"
    />
  );
}

// 図に渡す公式の線（無ければ何も足さない）
function officialChartProps(official) {
  if (!official) return {};
  return {
    extraValues: [official.value],
    renderOver: ({ y, W, pad }) => (
      <OfficialLine line={official} y={y} W={W} pad={pad} />
    ),
  };
}

function OfficialLegend({ line }) {
  if (!line) return null;
  return (
    <p className="trc-official-legend">
      <svg
        className="trc-official-sample"
        width="18"
        height="6"
        aria-hidden="true"
      >
        <line x1="0" x2="18" y1="3" y2="3" className="trc-official-line" />
      </svg>
      <BoatBadge n={line.boat} />
      <span className="trc-official-label">{line.label}</span>
    </p>
  );
}

/**
 * 太線にする艇を選ぶ札（線の無い艇は押せない）。1200px 以上は右の列で6艇の一覧（艇番・選手名・右端の値）になる。
 * 1199px 以下は名前と値を隠し、今までの札の横並び（オーナー 11/25 の案 A）
 */
export function BoatPicker({
  sortedPlayers,
  has,
  selected,
  onSelectBoat,
  valueOf,
  valueLabel,
}) {
  const { t } = useTranslation();
  return (
    <div className="trc-boats">
      {/* 1200px 以上の一覧の見出し（案内と値の札）。それ未満は隠す（visual-designer 11/25） */}
      <div className="trc-boats-head" aria-hidden="true">
        <span>{t("basicInfo.trend.pickHint")}</span>
        <span>{valueLabel ?? t("basicInfo.trend.latest")}</span>
      </div>
      {sortedPlayers.map((p) => (
        <button
          key={p.number}
          type="button"
          className="trc-boat"
          aria-pressed={p.number === selected}
          disabled={!has(p.number)}
          onClick={() => onSelectBoat(p.number)}
          aria-label={t("basicInfo.trend.selectBoat", { boat: p.number })}
        >
          <BoatBadge n={p.number} />
          <span className="trc-boat-name" translate="no">
            {p.name?.replace(/\s+/g, "")}
          </span>
          <span className="trc-boat-value">{valueOf?.(p.number) ?? "—"}</span>
        </button>
      ))}
      <span className="trc-hint">{t("basicInfo.trend.tapHint")}</span>
    </div>
  );
}

// 読み込み中の6艇の札（押せない・値は「—」）。valueOf は必ず渡す: 渡さないと分割代入が
// Object.prototype.valueOf を拾い、this の無い呼び出しで落ちる
const loadingPicker = (sortedPlayers) => (
  <BoatPicker
    sortedPlayers={sortedPlayers}
    has={() => false}
    onSelectBoat={() => {}}
    valueOf={() => null}
  />
);

// 今の値の下に並べるので、図は低くする（visual-designer 12/12: 線 375 で 180・1440 で 200、勝率の段は下の2行の分を足す）
function useTrendHeights() {
  const pc = useMinWidth(1200);
  // 375 の勝率の段は元の高さのまま（192 では 4.5〜5.5 の帯に段が重なり追えない。ファン評価 12/12 P2）
  return pc
    ? { lineHeight: 200, stepHeight: 212 }
    : { lineHeight: 180, stepHeight: 252 };
}

export default function BasicInfoTrend({
  metric,
  scope,
  grade,
  venueCode,
  sortedPlayers,
  recordsOf,
  selectedBoat,
  onSelectBoat,
  winRate,
  motorBand,
  officialAvgSt,
}) {
  const { t } = useTranslation();
  const { lineHeight, stepHeight } = useTrendHeights();
  if (metric === "winRate")
    return (
      <WinRateTrend
        {...winRate}
        chartHeight={stepHeight}
        sortedPlayers={sortedPlayers}
        selectedBoat={selectedBoat}
        renderPicker={(has, selected, valueOf) => (
          <BoatPicker
            sortedPlayers={sortedPlayers}
            has={has}
            selected={selected}
            onSelectBoat={onSelectBoat}
            valueOf={valueOf}
            valueLabel={t("basicInfo.trend.lastPeriod")}
          />
        )}
      />
    );
  const metricName = t(`basicInfo.metrics.${metric}`);
  const supported = TREND_METRICS.includes(metric);
  const loading = sortedPlayers.some(
    (p) => p.racerId && recordsOf(p.racerId) === undefined,
  );
  // 取得の失敗（null）は「記録が足りない」と分けて出す。失敗した艇は線から外れる
  const failed = sortedPlayers.some(
    (p) => p.racerId && recordsOf(p.racerId) === null,
  );
  const series =
    supported && !loading
      ? seriesOf({ sortedPlayers, recordsOf, metric, scope, grade, venueCode })
      : new Map();
  const selected = series.has(selectedBoat)
    ? selectedBoat
    : [...series.keys()][0];
  const official = officialLine(officialAvgSt, metric, selected, t);
  return (
    <div className="trc-wrap trc-wrap--wide">
      {supported && loading && (
        <TrendLoading
          height={lineHeight}
          picker={loadingPicker(sortedPlayers)}
          note={t("basicInfo.trend.note", { metric: metricName })}
        />
      )}
      {supported && failed && <InlineFetchError />}
      {supported && !loading && !failed && series.size === 0 && (
        <p className="trc-note">{t("basicInfo.trend.notEnough")}</p>
      )}
      {series.size > 0 && (
        // 1200px 以上は左に図・右に6艇の一覧と注記（.race-split、オーナー 11/25 の案 A）。それ未満は縦に並ぶ
        <div className="race-split trc-split">
          <div className="race-split__main">
            <TrendChart
              seriesByBoat={series}
              metric={metric}
              scale={{ ...trendScaleOf(metric), height: lineHeight }}
              selected={selected}
              renderBelow={bandBelow(motorBand, series.get(selected))}
              {...officialChartProps(official)}
            />
            <OfficialLegend line={official} />
          </div>
          <div className="race-split__side">
            <BoatPicker
              sortedPlayers={sortedPlayers}
              has={(boat) => series.has(boat)}
              selected={selected}
              onSelectBoat={onSelectBoat}
              valueOf={(boat) => endValue(series.get(boat), metric)}
            />
            <p className="trc-note">
              {t("basicInfo.trend.note", { metric: metricName })}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
