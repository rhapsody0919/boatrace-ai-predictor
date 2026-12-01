/**
 * グランプリの特集の、出場18人の期ごとの成績を1枚に重ねた線（オーナー 2026-12-01「重ねた方が良い」、見本 v3 を承認）。
 * 全員を薄く描き、選んだ1人だけ紫で太く値を添える。右端に名札。灰の点線は18人の平均。
 * 値と縦の範囲は src/pure/grandPrixPeriodTrend.js の grandPrixPeriodTrend、名札の位置は stackLabels。
 */
import { useRef } from "react";
import { useBoxWidth } from "../race/MeetSparklineHooks.jsx";
import { stepLabelParts } from "../../pure/racerWinRateSteps.js";
import { periodLineSegments } from "../../pure/periodLinesLayout.js";
import {
  GP_TREND_METRICS,
  stackLabels,
} from "../../pure/grandPrixPeriodTrend.js";
import "./GrandPrixPeriodOverlay.css";

const PAD = { l: 30, r: 74, t: 10, h: 240, b: 34 };

function RacerLine({ l, k, x, y, on, off, labelY, W, onSel }) {
  const cls = `gpo-line${on ? " gpo-line--on" : off ? " gpo-line--off" : ""}`;
  const v = (c) => c?.[k];
  return (
    <g
      className={cls}
      data-toban-line={l.r.toban}
      onClick={() => onSel(on ? null : l.r.toban)}
    >
      {periodLineSegments(l.r.cols, k, x, y).map((pts) => (
        <g key={pts[0]}>
          <polyline points={pts.join(" ")} className="gpo-hit" />
          <polyline points={pts.join(" ")} className="gpo-stroke" />
        </g>
      ))}
      {/* 選んでいない線は右端の点だけ（途中の点まで打つと7〜8の帯が読めなかった。visual-designer 12/01） */}
      {l.r.cols.map((c, j) =>
        v(c) == null || !(on || j === l.li) ? null : (
          <g key={j}>
            <circle cx={x(j)} cy={y(v(c))} r={on ? 3.5 : 1.8} />
            {on && (
              <text
                x={x(j)}
                y={y(v(c)) - 8}
                textAnchor="middle"
                className="gpo-val"
              >
                {v(c).toFixed(GP_TREND_METRICS[k].digits)}
              </text>
            )}
          </g>
        ),
      )}
      {/* 名札への引き出し線は選んだ1人だけ（18本を全て引くと交差して辿れなかった） */}
      {on && (
        <line
          x1={x(l.li) + 4}
          y1={y(v(l.r.cols[l.li]))}
          x2={W - PAD.r + 6}
          y2={labelY}
          className="gpo-leader"
        />
      )}
      <text
        x={W - PAD.r + 9}
        y={labelY + 4}
        className="gpo-name"
        translate="no"
      >
        {l.r.name}
      </text>
    </g>
  );
}

/**
 * @param {{trend: object, k: "winRate"|"top2Rate", sel: number|null, onSel: (toban: number|null) => void}} props
 *   trend は grandPrixPeriodTrend の戻り値、sel は太く出す選手の登録番号
 */
export default function GrandPrixPeriodOverlay({ trend, k, sel, onSel }) {
  // 座標の幅を枠の実際の幅にする（375px でも文字を縮めずに描く）。測る前は 320
  const ref = useRef(null);
  const W = Math.max(240, Math.floor(useBoxWidth(ref, true, true) || 320));
  const n = trend.periods.length;
  const x = (j) => PAD.l + ((W - PAD.l - PAD.r) * (j + 0.5)) / n;
  const y = (v) => PAD.t + PAD.h * (1 - (v - trend.lo) / (trend.hi - trend.lo));
  const { step } = GP_TREND_METRICS[k];
  const ticks = [];
  for (let g = trend.lo; g <= trend.hi + step / 2; g += step) ticks.push(g);
  const lines = trend.racers
    .map((r) => ({ r, li: r.cols.findLastIndex((c) => c?.[k] != null) }))
    .filter((l) => l.li >= 0);
  const labelY = stackLabels(
    lines.map((l) => ({ id: l.r.toban, y: y(l.r.cols[l.li][k]) })),
    12.5,
    PAD.t,
    PAD.t + PAD.h,
  );
  const picked = lines.find((l) => l.r.toban === sel);
  // 選んだ線を最後に描き、ほかの線の上に出す
  const ordered = picked
    ? [...lines.filter((l) => l !== picked), picked]
    : lines;
  return (
    <div ref={ref} className="gpo">
      <svg
        width={W}
        height={PAD.t + PAD.h + PAD.b}
        role="img"
        aria-label={`出場18人の${GP_TREND_METRICS[k].label}の推移`}
      >
        <g className="gpo-axis">
          {ticks.map((g) => (
            <path
              key={`grid${g}`}
              d={`M${PAD.l} ${y(g)}H${W - PAD.r + 4}`}
              className="gpo-grid"
            />
          ))}
          {ticks.map((g) => (
            <text
              key={`tick${g}`}
              x={PAD.l - 4}
              y={y(g) + 3}
              textAnchor="end"
              className="gpo-tick"
            >
              {g}
            </text>
          ))}
        </g>
        {trend.periods.map((p, j) => {
          const { from, to, month } = stepLabelParts(p);
          return (
            <text
              key={p.calcFrom}
              x={x(j)}
              y={PAD.t + PAD.h + 14}
              textAnchor="middle"
              className="gpo-tick"
            >
              <tspan x={x(j)}>{from}〜</tspan>
              <tspan x={x(j)} dy="12">
                {month === null ? to : `${month}月`}
              </tspan>
            </text>
          );
        })}
        {periodLineSegments(
          trend.avg.map((v) => ({ v })),
          "v",
          x,
          y,
        ).map((pts) => (
          <polyline key={pts[0]} points={pts.join(" ")} className="gpo-avg" />
        ))}
        {ordered.map((l) => (
          <RacerLine
            key={l.r.toban}
            l={l}
            k={k}
            x={x}
            y={y}
            on={l === picked}
            off={Boolean(picked) && l !== picked}
            labelY={labelY.get(l.r.toban)}
            W={W}
            onSel={onSel}
          />
        ))}
      </svg>
    </div>
  );
}
