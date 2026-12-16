/**
 * 6基のモーターの推移の線（今の世代＝入れ替えの後だけ。オーナー 2026-11-25 承認のモック改訂2）。
 * 横は入れ替えの日から今日までの日付で、6基とも同じ。率は節ごとの公式の点、展示タイムは直近30走の平均。
 * 描き始めの走数に届く前の区間は地を塗り「描かない」と書く。選んだ艇だけ太線にし、率なら節の点も打つ。
 * 線の色・目盛りの見た目は TrendChart.css（選手の推移の線）の trc- を使い、ここに固有の物は MotorTrendChart.css。
 * 2つの CSS の読み込みは使う側が持つ（TrendChart と同じ）。
 */
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { BOAT_COLORS } from "../../utils/colors";
import { TrendBadge } from "../common/TrendLegend.jsx";
import { GridLines, TipSlot } from "../race/basic-info/TrendChart.jsx";
import { useChartWidth } from "../race/basic-info/useChartWidth.js";
import { useChartPick } from "../race/basic-info/useChartPick.js";
import { wideChartHeight } from "../../pure/trendChartHeight.js";
import { finalMarkBaseline, valueOnLine } from "../../pure/motorFinalMark.js";

// 一覧の下に既定で並べるので低くする（前 250。visual-designer 12/12 の推移の図の高さの目安）
const BASE_H = 200;
const PAD = { l: 34, r: 76, t: 24, b: 36 };
const dayOf = (date) => Date.parse(`${date}T00:00:00Z`) / 86400000;
const slash = (date) => `${Number(date.slice(5, 7))}/${date.slice(8, 10)}`;
// 展示タイムは秒（exhibition）とレース内の平均との差（exhibitionDiff、オーナー 2026-11-25「B 差で作る」）。どちらも小さいほど速い
const isEx = (metric) => metric === "exhibition" || metric === "exhibitionDiff";
// 差は符号を付ける（−0.03 は平均より0.03秒速い）。丸めて0になる値は ±0.00
const signed = (v) => {
  const s = Math.abs(v).toFixed(2);
  return s === "0.00" ? "±0.00" : `${v < 0 ? "−" : "+"}${s}`;
};
const fmt = (metric, v) => (metric === "exhibitionDiff" ? signed(v) : isEx(metric) ? v.toFixed(2) : v.toFixed(1));

function scaleOf(seriesByBoat, metric, generationStart, today, W, H) {
  const all = [...seriesByBoat.values()].flat().map((p) => p.value);
  const step = isEx(metric) ? 0.02 : 5;
  const lo = Math.floor(Math.min(...all) / step) * step - step;
  const hi = Math.ceil(Math.max(...all) / step) * step + step;
  const d0 = dayOf(generationStart);
  const span = Math.max(1, dayOf(today) - d0);
  const x = (date) => PAD.l + ((W - PAD.l - PAD.r) * (dayOf(date) - d0)) / span;
  // 展示タイムは小さいほど速いので上に描く
  const y = (v) => {
    const r = (v - lo) / (hi - lo);
    return PAD.t + (H - PAD.t - PAD.b) * (isEx(metric) ? r : 1 - r);
  };
  const tickStep = isEx(metric) ? 0.04 : 10;
  const ticks = [];
  for (let g = Math.ceil(lo / tickStep) * tickStep; g <= hi + 1e-9; g += tickStep) ticks.push(g);
  return { x, y, ticks };
}

// 選んだ艇の節の点の上に優出・優勝の印（F-044）。labelOf は節の初日 → 字（無ければ印なし）
function markBaseline(p, selected, seriesByBoat, y, bottom) {
  const ys = [...seriesByBoat]
    .filter(([boat]) => boat !== selected)
    .map(([, series]) => valueOnLine(series, p.date))
    .filter((v) => v !== null)
    .map((v) => y(v));
  return finalMarkBaseline(y(p.value), ys, bottom);
}

function FinalMarks({ points, labelOf, x, y, selected, seriesByBoat, bottom }) {
  return points
    .filter((p) => !p.extended && labelOf.has(p.date))
    .map((p) => (
      <text key={p.date} x={x(p.date)} y={markBaseline(p, selected, seriesByBoat, y, bottom)} textAnchor="middle" className="trc-axisnote mtc-final" fontWeight={700}>
        {labelOf.get(p.date)}
      </text>
    ));
}

function Line({ points, boat, selected, showDots, x, y }) {
  const d = points.map((p) => `${x(p.date)},${y(p.value)}`).join(" ");
  const w = selected ? 3 : 1.4;
  const end = points[points.length - 1];
  return (
    <g className={`trc-line trc-line-${boat}`}>
      {/* 1号艇の白・2号艇の黒・5号艇の黄は地に溶けるので縁を付ける */}
      {[1, 2, 5].includes(boat) && (
        <polyline className="trc-halo" points={d} fill="none" strokeWidth={w + 1.4} />
      )}
      <polyline className="trc-stroke" points={d} fill="none" strokeWidth={w} />
      {showDots &&
        points
          .filter((p) => !p.extended)
          .map((p) => (
            <circle key={p.date} cx={x(p.date)} cy={y(p.value)} r={2.6} fill={BOAT_COLORS[boat].bg} stroke="#9ca3af" strokeWidth={0.6} />
          ))}
      <circle cx={x(end.date)} cy={y(end.value)} r={selected ? 4.5 : 3} fill={BOAT_COLORS[boat].bg} stroke="#9ca3af" />
    </g>
  );
}

// 右端の値の札。上下へ逃がして図の中に収め、点から折れた引き出し線を付ける（visual-designer 11/24）
function EndLabels({ seriesByBoat, selected, y, metric, W, H }) {
  const gap = 16;
  const items = [...seriesByBoat.entries()]
    .map(([boat, s]) => ({ boat, v: s[s.length - 1].value }))
    .map((e) => ({ ...e, py: y(e.v), k: y(Number(e.v.toFixed(isEx(metric) ? 2 : 1))) }))
    .sort((a, b) => a.k - b.k || a.boat - b.boat);
  items.forEach((e, i) => (e.yy = Math.max(e.py, i ? items[i - 1].yy + gap : PAD.t)));
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const limit = i === items.length - 1 ? H - PAD.b : items[i + 1].yy - gap;
    items[i].yy = Math.min(items[i].yy, limit);
  }
  const lx = W - PAD.r + 24;
  return items.map((e) => (
    <g key={e.boat} className="tl-end">
      <polyline points={`${W - PAD.r + 4},${e.py} ${W - PAD.r + 12},${e.py} ${lx - 8},${e.yy}`} fill="none" className="tl-leader" />
      <TrendBadge x={lx} y={e.yy} boat={e.boat} />
      <text x={lx + 10} y={e.yy + 4} className="tl-end-value" fontWeight={e.boat === selected ? 700 : 400}>
        {fmt(metric, e.v)}
      </text>
    </g>
  ));
}

function Axis({ generationStart, today, firstDate, metric, x, W, H }) {
  const { t } = useTranslation();
  const mid = new Date(((dayOf(generationStart) + dayOf(today)) / 2) * 86400000).toISOString().slice(0, 10);
  return (
    <g>
      {firstDate > generationStart && (
        <rect x={PAD.l + 1} y={PAD.t} width={Math.max(0, x(firstDate) - PAD.l - 1)} height={H - PAD.b - PAD.t} className="mtc-before" />
      )}
      {isEx(metric) && (
        <text x={W - PAD.r} y={PAD.t - 8} className="trc-tick" textAnchor="end">
          {t("analysis.motor.genTrend.faster")}
        </text>
      )}
      <text x={x(generationStart)} y={H - 20} className="trc-tick trc-latest">
        {t("analysis.motor.genTrend.swapped", { date: slash(generationStart) })}
      </text>
      <text x={x(mid)} y={H - 20} className="trc-tick" textAnchor="middle">
        {slash(mid)}
      </text>
      <text x={x(today)} y={H - 20} className="trc-tick trc-latest" textAnchor="middle">
        {t("analysis.motor.genTrend.today")}
      </text>
    </g>
  );
}

/**
 * @param {{seriesByBoat: Map<number, Array<{date:string,value:number,extended?:boolean}>>,
 *   metric: "top2Rate"|"top3Rate"|"exhibition", selected: number, generationStart: string, today: string}} props
 *   seriesByBoat は点のある艇だけ（空の系列を入れない）。1艇も無いときは使う側が空の状態を出す
 *   renderTip を渡すと、選んだ艇の節の点（今日まで延ばした右端は除く）を拾い、吹き出しを描く（選手の推移と同じ useChartPick）
 *   finalLabels（節の初日 → 字の Map）を渡すと、選んだ艇の節の点の上に優出・優勝の印を描く（F-044）
 */
// 選んだ点の縦の点線と印、点を拾う当たりの面（図の中の全面、透明）。縦のスクロールは指に任せる
// 吹き出しに渡す値。押す前は最新の節を出し印を付ける。押せば押した節に替わる（TrendChart と同じ。取りまとめ 12/01）
function tipPropsOf(sel, pick, close, x, W) {
  const point = sel[pick ? pick.i : sel.length - 1];
  if (!point) return null;
  return { point, leftPct: (x(point.date) / W) * 100, pinned: Boolean(pick?.pinned), onClose: close, latest: !pick };
}

function PickLayer({ px, py, selected, W, H, pointer }) {
  return (
    <>
      {px !== null && (
        <g className="trc-pick">
          <line x1={px} x2={px} y1={PAD.t} y2={H - PAD.b} className="trc-pick-line" />
          <circle cx={px} cy={py} r={7.5} className="trc-pick-ring" />
          <circle cx={px} cy={py} r={6} fill={BOAT_COLORS[selected].bg} className="trc-pick-dot" />
        </g>
      )}
      <rect className="trc-hit" x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={H - PAD.t - PAD.b} fill="transparent" {...pointer} />
    </>
  );
}

// 縦軸の単位の字（率は %、展示タイムは秒、差は秒の差）
function unitText(metric, t) {
  if (metric === "exhibitionDiff") return t("analysis.motor.genTrend.unitSecDiff");
  return isEx(metric) ? t("analysis.motor.genTrend.unitSec") : "%";
}

// 描く順: 選んだ艇を最後（いちばん上）にする
function drawOrder(seriesByBoat, selected) {
  const order = [...seriesByBoat.keys()].filter((b) => b !== selected);
  return seriesByBoat.has(selected) ? [...order, selected] : order;
}

// 図の中身（格子・単位・軸・線・印・右端の札・押した点の面）。MotorTrendChart の枝を小さくするために分けた
function ChartLayers({ seriesByBoat, metric, selected, generationStart, today, finalLabels, renderTip, x, y, ticks, W, H, order, tipProps, handlers }) {
  const { t } = useTranslation();
  const firstDate = [...seriesByBoat.values()].map((s) => s[0].date).sort()[0];
  return (
    <>
      <GridLines ticks={ticks} y={y} x1={PAD.l} x2={W - PAD.r} label={(g) => (isEx(metric) ? fmt(metric, g) : Math.round(g))} />
      <text x={PAD.l - 4} y={PAD.t - 8} className="trc-tick" textAnchor="end">
        {unitText(metric, t)}
      </text>
      <Axis generationStart={generationStart} today={today} firstDate={firstDate} metric={metric} x={x} W={W} H={H} />
      {order.map((boat) => (
        <Line key={boat} points={seriesByBoat.get(boat)} boat={boat} selected={boat === selected} showDots={metric !== "exhibition" && boat === selected} x={x} y={y} />
      ))}
      {finalLabels && seriesByBoat.has(selected) && <FinalMarks points={seriesByBoat.get(selected)} labelOf={finalLabels} x={x} y={y} selected={selected} seriesByBoat={seriesByBoat} bottom={H - PAD.b} />}
      <EndLabels seriesByBoat={seriesByBoat} selected={selected} y={y} metric={metric} W={W} H={H} />
      {renderTip && <PickLayer px={tipProps && x(tipProps.point.date)} py={tipProps && y(tipProps.point.value)} selected={selected} W={W} H={H} pointer={handlers} />}
    </>
  );
}

export default function MotorTrendChart({ seriesByBoat, metric, selected, generationStart, today, renderTip = null, finalLabels = null, fit = false }) {
  const { t } = useTranslation();
  const [ref, W] = useChartWidth();
  // fit（/my の部品）: 広い部品では高さを伸ばす。ほかの画面は 200 のまま
  const H = fit ? wideChartHeight(W, BASE_H) : BASE_H;
  const { x, y, ticks } = scaleOf(seriesByBoat, metric, generationStart, today, W, H);
  const order = drawOrder(seriesByBoat, selected);
  const boxRef = useRef(null);
  const sel = renderTip ? (seriesByBoat.get(selected) ?? []).filter((p) => !p.extended) : [];
  const { pick, close, handlers } = useChartPick({ xs: sel.map((p) => x(p.date)), key: `${selected}-${metric}`, W, boxRef });
  // 押す前は最新の節を出し印を付ける。押せば押した節に替わる（TrendChart と同じ）
  const tipProps = tipPropsOf(sel, pick, close, x, W);
  return (
    <div ref={boxRef}>
    <div className="trc-chartbox">
    <svg ref={ref} className="trc-svg mtc-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t(`analysis.motor.genTrend.title.${metric}`)}>
      <ChartLayers seriesByBoat={seriesByBoat} metric={metric} selected={selected} generationStart={generationStart} today={today} finalLabels={finalLabels}
        renderTip={renderTip} x={x} y={y} ticks={ticks} W={W} H={H} order={order} tipProps={tipProps} handlers={handlers} />
    </svg>
    </div>
    {/* 押した節の値は図の下の決まった枠（TrendChart の TipSlot。推移の図の共通の形、オーナー 2026-12-01） */}
    {renderTip && <TipSlot hint={false}>{tipProps && renderTip(tipProps)}</TipSlot>}
    </div>
  );
}
