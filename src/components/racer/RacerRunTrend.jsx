/**
 * 選手ページの走ごとの推移（P-31 展示タイム・P-32 ST）を、共通の推移の図（race/basic-info/TrendChart）の
 * 1本の線で描く（オーナー 2026-11-26「既に線がある部品を共通の推移の図へ」）。横軸は走の順で、目盛りは日付。
 * 点を押すと吹き出しにその走の日付・会場・R・艇番→進入・着順・ST と、レース詳細への飛び先が出る。
 * データは props（推移の点の行）で受け取り、自分では取らない（docs/design/indicator-parts/plan.md §13）。
 */
import { trendScaleOf } from "../../pure/trendMetricScale.js";
import TrendChart from "../race/basic-info/TrendChart";
import "../race/basic-info/TrendChart.css";

// 線の鍵。選手ページは今の艇番が無いので札を出さず（尺度の noBadge）、線の色も CSS で文字の色にする
const LINE_KEY = 1;

const METRIC = {
  exhibition: {
    scaleKey: "racerRunExhibition",
    valueOf: (d) => d.avg_exhibition_time,
    flagOf: () => null,
  },
  // フライングの走は値の線から外し、上の帯に F
  st: {
    scaleKey: "racerRunSt",
    valueOf: (d) => d.start_timing,
    flagOf: (d) => (d.flying != null ? "F" : null),
  },
};

const dateLabel = (d) =>
  `${d.slice(2, 4)}/${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

// 推移の点の行（racerVenueBoatStats の series）を、走の順に横いっぱいに並べた図の点にする
function runPointsOf(rows, metric) {
  const { valueOf, flagOf } = METRIC[metric];
  const n = rows.length;
  return rows.map((d, i) => ({
    raceId: d.raceKey,
    date: d.run.date,
    value: valueOf(d) ?? null,
    flag: flagOf(d),
    xr: n > 1 ? i / (n - 1) : 1,
    run: d.run,
  }));
}

// 日付の目盛りは最初・1/3・2/3・最後の4つ（走が多いので間引く）
function xTicksOf(points) {
  const n = points.length;
  const at = [0, Math.round((n - 1) / 3), Math.round((2 * (n - 1)) / 3), n - 1];
  return [...new Set(at)].map((i) => ({
    xr: points[i].xr,
    label: dateLabel(points[i].run.date),
  }));
}

// 右端の札の列に置く比べる線の札の縦の位置。最新の値の札（ey）と、札どうし（2行で約24、間を空けて28）が重ならないよう下へずらす
function labelYs(targets, ey) {
  const order = targets.map((t, i) => ({ i, t })).sort((a, b) => a.t - b.t);
  const out = [];
  let prev = -Infinity;
  order.forEach(({ i, t }) => {
    let ly = Math.max(t + 3, prev + 28);
    if (Math.abs(ly - ey) < 14) ly = Math.max(ey + 18, prev + 28);
    out[i] = ly;
    prev = ly;
  });
  return out;
}

// 比べる横線（オーナー 2026-11-27）。期間の平均（点線）は同じ画面のカードの平均ST・平均展示タイム（絞り込みの範囲の全走、
// F を除く）と同じ値で、スマホ幅で直近50走だけ描くときも変えない（data-scientist 11/27）。ST には今の級×同じ進入コースの
// 全国平均（破線）も引く。札は右端の札の列（狭い 66）に2行（名前と値／母数）で置く
function CompareLines({ sel, x, y, W, pad, lines }) {
  const x1 = x(0, sel.length);
  const x2 = x(sel.length - 1, sel.length);
  const last = sel.findLast((p) => p.value != null);
  const ey = last ? y(last.value) : -Infinity;
  const ys = labelYs(
    lines.map((l) => y(l.value)),
    ey,
  );
  return (
    <g className="racer-run-compare">
      {lines.map((l, k) => (
        <g key={l.cls}>
          <line
            x1={x1}
            x2={x2}
            y1={y(l.value)}
            y2={y(l.value)}
            className={`racer-run-line-${l.cls}`}
          />
          <text className={`racer-run-label racer-run-label-${l.cls}`}>
            <tspan x={W - pad.r + 8} y={ys[k]}>
              {l.text}
            </tspan>
            <tspan x={W - pad.r + 8} dy={12}>
              {l.sub}
            </tspan>
          </text>
        </g>
      ))}
    </g>
  );
}

// トップST の印（オーナー承認 2026-12-10 のモック v5）。金は「6艇の中の最良」の色で、トップST はその意味に合う。
// 点の上に金の丸、図の下の帯に金の縦線（全期間でも多い時期・少ない時期が一目で分かる）
const TOP_BAND = 18;
function TopStMarks({ sel, x, y, h, W, pad }) {
  const tops = sel
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.run?.isTopSt && p.value != null);
  const bandY = h + 4;
  return (
    <g className="racer-run-top">
      {tops.map(({ p, i }) => (
        <g key={p.raceId}>
          <circle
            className="racer-run-top-glow"
            cx={x(i, sel.length)}
            cy={y(p.value)}
            r={7}
          />
          <circle
            className="racer-run-top-dot"
            cx={x(i, sel.length)}
            cy={y(p.value)}
            r={4}
          />
        </g>
      ))}
      <rect
        className="racer-run-top-band"
        x={pad.l}
        y={bandY}
        width={Math.max(0, W - pad.l - pad.r)}
        height={TOP_BAND - 6}
      />
      {tops.map(({ p, i }) => (
        <line
          key={p.raceId}
          className="racer-run-top-tick"
          x1={x(i, sel.length)}
          x2={x(i, sel.length)}
          y1={bandY + 1}
          y2={bandY + TOP_BAND - 7}
        />
      ))}
    </g>
  );
}

// 着順の点（展示と本番の合い方、オーナー 2026-12-16）。3着以内＝塗り・4〜6着＝白抜きの2種だけ（金・色は使わない）。
// 着順の無い走・F・L・欠場は点を置かない（率にも入れない tierRatesOf と同じ線）
const NO_FINISH_MARKS = new Set(["F", "L", "欠"]);
function FinishDots({ sel, x, y }) {
  // 点の半径は点の間隔から決める（375px・40走で間隔約6px。目安、根拠なし）。細いときは白抜きの線も細くする
  const gap = sel.length > 1 ? x(1, sel.length) - x(0, sel.length) : 8;
  const r = Math.min(3.5, Math.max(2.5, gap / 2 - 0.75));
  return (
    <g className="racer-run-finish">
      {sel.map((p, i) =>
        p.value == null || p.run?.finishRank == null || NO_FINISH_MARKS.has(p.run.finishMark ?? "") ? null : (
          <circle
            key={p.raceId}
            cx={x(i, sel.length)}
            cy={y(p.value)}
            r={r}
            strokeWidth={r < 3 ? 1 : undefined}
            className={p.run.finishRank <= 3 ? "racer-run-finish-in" : "racer-run-finish-out"}
          />
        ),
      )}
    </g>
  );
}

/**
 * @param {{ rows: Array<object>, metric: "exhibition"|"st", label: string, topMarks?: boolean, finishDots?: boolean,
 *   lines?: Array<{value: number, text: string, sub: string, cls: "avg"|"base"}> }} props
 */
export default function RacerRunTrend({
  rows,
  metric,
  label,
  lines = [],
  topMarks = false,
  finishDots = false,
}) {
  const points = runPointsOf(rows, metric);
  if (points.length === 0) return null;
  const shown = lines.filter((l) => l?.value != null);
  return (
    <div className={`racer-run-trend${finishDots ? " racer-run-trend--finish" : ""}`}>
      <TrendChart
        seriesByBoat={new Map([[LINE_KEY, points]])}
        metric={metric}
        scale={trendScaleOf(METRIC[metric].scaleKey)}
        selected={LINE_KEY}
        label={label}
        lineClass="racer-run-series"
        xTicks={xTicksOf(points)}
        extraValues={shown.map((l) => l.value)}
        extraHeight={topMarks ? TOP_BAND : 0}
        renderOver={
          shown.length > 0 || topMarks || finishDots
            ? ({ x, y, W, h, pad, sel }) => (
                <>
                  {finishDots && <FinishDots {...{ sel, x, y }} />}
                  {topMarks && <TopStMarks {...{ sel, x, y, h, W, pad }} />}
                  {shown.length > 0 && (
                    <CompareLines
                      sel={sel}
                      x={x}
                      y={y}
                      W={W}
                      pad={pad}
                      lines={shown}
                    />
                  )}
                </>
              )
            : undefined
        }
      />
    </div>
  );
}
