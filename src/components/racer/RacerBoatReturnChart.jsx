/**
 * 枠番別回収率の推移の線（1つの枠番の単勝・複勝の、各走の時点までの通算）。
 * オーナー承認 2026-11-26（side-session-notes の g2-racer/rr3）。帯は付けない（推移の線のオーナー決定）。
 * 100% の基準の点線があるので縦軸は0から。単位は軸に1回だけ書く。単勝の払戻金が大きい走に○、
 * いちばん大きい走だけに日付を付ける（金額は札にしない。wording-editor 2026-11-26）。
 * 全部の点に走数を出す（オーナー 2026-11-26）: 横軸は「N走目」と日付の2段、図を押すとその点の走数・日付・値を上に出す
 */
import { useState } from "react";
import { endLabelLayout } from "../../pure/endLabelLayout.js";
import { useBoxWidth } from "../../hooks/useBoxWidth.js";
import "../common/TrendLegend.css";

// 座標の幅 W は枠の幅（useBoxWidth）。字は画面の上でスマホ 11px・PC 13px。枠が測れる前だけ W0
const W0 = 340;
const H = 224;
const PAD = { l: 48, r: 82, t: 26, b: 42 };
const STEPS = [50, 100, 250, 500, 1000, 2500, 5000];

function scaleOf(points, W) {
  const max = Math.max(150, ...points.flatMap((p) => [p.win, p.place]));
  const step = STEPS.find((s) => (max * 1.08) / s <= 5) ?? 10000;
  const hi = Math.ceil((max * 1.08) / step) * step;
  const x = (i) => PAD.l + ((W - PAD.l - PAD.r) * i) / Math.max(1, points.length - 1);
  const y = (v) => PAD.t + (H - PAD.t - PAD.b) * (1 - v / hi);
  const ticks = [];
  for (let v = 0; v <= hi; v += step) ticks.push(v);
  return { x, y, ticks };
}

const linePoints = (points, key, x, y) => points.map((p, i) => `${x(i)},${y(p[key])}`).join(" ");

/** いちばん大きい単勝の払戻の走に、空いている側へ引き出し線で日付を置く */
function TopMark({ points, x, y, W, fs }) {
  let top = -1;
  points.forEach((p, i) => {
    if (p.bigWin && (top < 0 || p.bigWin > points[top].bigWin)) top = i;
  });
  if (top < 0) return null;
  const px = x(top);
  const py = y(points[top].win);
  const below = py < (PAD.t + H - PAD.b) / 2;
  const ly = below ? Math.min(py + 26, H - PAD.b - 4) : Math.max(py - 20, PAD.t + 8);
  const lx = Math.min(Math.max(px, PAD.l + 18), W - PAD.r - 18);
  return (
    <g>
      <line x1={px} y1={py + (below ? 4 : -4)} x2={lx} y2={ly + (below ? -11 : 3)} stroke="var(--text-secondary)" />
      <text x={lx} y={ly} textAnchor="middle" fontSize={fs} fill="var(--text-primary)">
        {points[top].date}
      </text>
    </g>
  );
}

const pct = (v) => `${Math.round(v).toLocaleString("ja-JP")}%`;

function EndLabels({ last, x, y, index, fs }) {
  const lx = x(index) + 6;
  // 2つの札が近いときは、推移の図に共通の endLabelLayout で上下に離す（札の間 14px、図の外へ出さない）
  const ends = endLabelLayout(
    [
      { key: "win", y: y(last.win), text: `単勝 ${pct(last.win)}`, className: "rbr-end-win", r: 3.5 },
      { key: "place", y: y(last.place), text: `複勝 ${pct(last.place)}`, className: "rbr-end-place", r: 3 },
    ],
    { gap: 14, top: PAD.t, bottom: H - PAD.b },
  );
  return ends.map((e) => (
    <g key={e.key} className="tl-end">
      {e.yy !== e.y && <line x1={x(index) + 3} y1={e.y} x2={lx - 2} y2={e.yy} className="tl-leader" />}
      <circle cx={x(index)} cy={e.y} r={e.r} className={e.className} />
      <text x={lx} y={e.yy + 4} className={`tl-end-value ${e.className}`} style={{ fontSize: fs }}>
        {e.text}
      </text>
    </g>
  ));
}

/** 押した位置にいちばん近い点の添字（viewBox の座標に直して比べる） */
function nearestIndex(event, points, x, W) {
  const box = event.currentTarget.getBoundingClientRect();
  const vx = ((event.clientX - box.left) / box.width) * W;
  return points.reduce((best, _, i) => (Math.abs(x(i) - vx) < Math.abs(x(best) - vx) ? i : best), 0);
}

export default function RacerBoatReturnChart({ points }) {
  const [ref, W, fs] = useBoxWidth(W0);
  const { x, y, ticks } = scaleOf(points, W);
  const last = points.length - 1;
  const [pick, setPick] = useState(null);
  // 押した位置が点の数を超えたら最新の点にする（key で作り直すが、念のため範囲に収める）
  const at = pick !== null && pick <= last ? pick : last;
  const dateTicks = [...new Set([0, Math.floor(last / 2), last])];
  return (
    <>
      <p className="rbr-readout" aria-live="polite">
        {points[at].n}走目（{points[at].date}）単勝 {pct(points[at].win)}・複勝 {pct(points[at].place)}
      </p>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="rbr-chart" style={{ maxWidth: "none" }} role="img" aria-label="単勝・複勝の回収率の通算の推移。押すとその走の値を上に出す" onClick={(e) => setPick(nearestIndex(e, points, x, W))}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="var(--border-hairline)" />
          <text x={PAD.l - 4} y={y(v) + 4} textAnchor="end" fontSize={fs} fill="var(--text-secondary)">
            {v.toLocaleString("ja-JP")}
          </text>
        </g>
      ))}
      <text x={PAD.l - 4} y={PAD.t - 12} textAnchor="end" fontSize={fs} fill="var(--text-secondary)">
        （%）
      </text>
      <line x1={PAD.l} x2={W - PAD.r} y1={y(100)} y2={y(100)} stroke="var(--text-secondary)" strokeDasharray="4 3" />
      <polyline points={linePoints(points, "place", x, y)} fill="none" stroke="var(--text-secondary)" strokeWidth={1.5} />
      <polyline points={linePoints(points, "win", x, y)} fill="none" stroke="var(--brand-accent-primary)" strokeWidth={2.2} />
      {points.map((p, i) =>
        p.bigWin ? <circle key={p.raceId} cx={x(i)} cy={y(p.win)} r={3} fill="var(--surface-card)" stroke="var(--text-primary)" strokeWidth={1.2} /> : null,
      )}
      <line x1={x(at)} x2={x(at)} y1={PAD.t} y2={H - PAD.b} stroke="var(--text-secondary)" strokeWidth={0.8} />
      <TopMark points={points} x={x} y={y} W={W} fs={fs} />
      <EndLabels last={points[last]} x={x} y={y} index={last} fs={fs} />
      {dateTicks.map((i) => (
        <text key={i} x={x(i)} y={H - 22} textAnchor="middle" fontSize={fs} fill="var(--text-secondary)">
          <tspan x={x(i)}>{points[i].n}走目</tspan>
          <tspan x={x(i)} dy={14}>{points[i].date}</tspan>
        </text>
      ))}
      </svg>
    </>
  );
}
