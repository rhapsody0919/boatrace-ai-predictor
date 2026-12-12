/**
 * モーター調子の1基の率の推移の図（オーナー 2026-12-01「案A で作り直す」、visual-designer・ファン評価 12/01）。
 * 推移の図の共通の形: 1枚の図・共通の縦軸に線を重ね、右端に名前と値、押す（←→ Home End Esc）と縦の点線と
 * 図の下の決まった枠に値を出す。押す前は最新の点を出す。点は節ごとに1つ（src/pure/motorRateTrendView.js）。
 * 横の位置は推移の行の番号（年をまたぐ MM-DD を日付として並べない）
 * 秒の値（展示タイム）にも使う: 縦軸を渡し、上ほど速い向き（reversed）、点は行ごと（everyRow）、桁と単位を選ぶ（R-141・T-13、オーナー 12/7）。
 * fitWidth は箱の幅いっぱいに描く（viewBox の幅を箱の幅に合わせ、文字の大きさは変えない。1440px で詰まらないように、オーナー 12/7「全幅」）
 */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { endLabelLayout } from "../../pure/endLabelLayout.js";
import {
  dotIndexes,
  meetPoints,
  monthTickIndexes,
  rateAxis,
} from "../../pure/motorRateTrendView.js";
import { useMinWidth } from "../../hooks/useMinWidth.js";
import "../common/TrendLegend.css";

const NARROW = 340;
const H = 200;
const TOP = 8;
const BOTTOM = H - 22;
const md = (mmdd) => mmdd.replace(/^0/, "").replace("-0", "/").replace("-", "/");

function useMeetPick(n) {
  const [pick, setPick] = useState(null);
  const p = pick != null && pick < n ? pick : null;
  const last = n - 1;
  const keys = {
    ArrowLeft: () => (p == null ? last : Math.max(0, p - 1)),
    ArrowRight: () => (p == null ? 0 : Math.min(last, p + 1)),
    Home: () => 0,
    End: () => last,
    Escape: () => null,
  };
  const onKeyDown = (e) => {
    if (!keys[e.key]) return;
    e.preventDefault();
    setPick(keys[e.key]());
  };
  return { pick: p, setPick, onKeyDown };
}

// 箱の幅（px）。ResizeObserver の無い所（試しの描画）は null で、既定の幅で描く
function useBoxWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

function Axis({ axis, y, xs, top, tickUnit, tickDigits, everyRow, g: { W, L, R, xLabelY } }) {
  // 節ごとの点（率）は先頭・真ん中・最新。日ごとの点（展示タイム）は月の変わり目（点が多く、真ん中1つでは時期が読めない）
  const labels = everyRow
    ? monthTickIndexes(xs.map((e) => e.date), xs.map((e) => e.x), 40)
    : [...new Set([0, Math.floor((xs.length - 1) / 2), xs.length - 1])];
  return (
    <>
      {axis.ticks.map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R + 4} y1={y(v)} y2={y(v)} className="tl-leader" />
          <text x={L - 4} y={y(v) + 4} textAnchor="end" className="tl-tick mrt-y" data-tick={v.toFixed(tickDigits)}>
            {v.toFixed(tickDigits)}
            {v === top ? tickUnit : ""}
          </text>
        </g>
      ))}
      {labels.map((k) => (
        <text key={k} x={xs[k].x} y={xLabelY} textAnchor="middle" className="tl-tick mrt-x">
          {md(xs[k].date)}
        </text>
      ))}
    </>
  );
}

const has = (v) => typeof v === "number";

// 値の無い点（1着率の最初の節等）で線を切る
function segmentsOf(pts, key, xs, y) {
  const out = [];
  let cur = [];
  pts.forEach((p, k) => {
    if (has(p[key])) cur.push(`${xs[k].x},${y(p[key])}`);
    else if (cur.length) {
      out.push(cur);
      cur = [];
    }
  });
  if (cur.length) out.push(cur);
  return out;
}

function Line({ s, pts, xs, y, dots, at }) {
  return (
    <g className="mrt-line" data-key={s.key}>
      {segmentsOf(pts, s.key, xs, y).map((seg) => (
        <polyline key={seg[0]} points={seg.join(" ")} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" />
      ))}
      {pts.map((p, k) =>
        has(p[s.key]) && (dots.has(k) || k === at) ? (
          <circle
            key={k}
            cx={xs[k].x}
            cy={y(p[s.key])}
            r={k === at ? 4.5 : 2.8}
            fill={k === at ? "var(--surface-card)" : s.color}
            stroke={s.color}
            strokeWidth={k === at ? 2 : 0}
          />
        ) : null,
      )}
    </g>
  );
}

// 枠の1行の値。runsKey のある系列（1着率）は走数を添える（走数の少ない間の振れを読めるように）
function valueText(t, s, p, digits, unit) {
  if (!has(p[s.key])) return "—";
  if (s.runsKey) return t("analysis.motor.rate1WithRuns", { rate: p[s.key].toFixed(digits), n: p[s.runsKey] });
  return `${p[s.key].toFixed(digits)}${unit}`;
}

const DEFAULTS = {
  reversed: false, everyRow: false, digits: 1, tickDigits: 0, unit: "%", tickUnit: "%",
  endUnit: "", left: 30, right: 70, fitWidth: false,
};

// 点・横の位置・縦軸・丸を打つ番号（描く前の計算）
function layoutOf(o, W) {
  const keys = o.series.map((s) => s.key);
  const pts = o.everyRow ? o.data : meetPoints(o.data, keys);
  const span = Math.max(1, o.data.length - 1);
  const xs = pts.map((p) => ({ date: p.date, x: o.left + (o.data.indexOf(p) / span) * (W - o.left - o.right) }));
  const axis = o.axis ?? rateAxis(pts.flatMap((p) => keys.map((k) => p[k])).filter(has));
  const share = (v) => ((v - axis.lo) / (axis.hi - axis.lo)) * (BOTTOM - TOP);
  const y = (v) => (o.reversed ? TOP + share(v) : BOTTOM - share(v));
  // 日ごとの点は丸を打たない（間引いた丸が値と関係の無い日の印に見える。ファン評価 12/7）。最新の点・押した点だけ
  const dots = o.everyRow ? new Set() : dotIndexes(xs.map((e) => e.x), 12);
  return { pts, xs, axis, y, dots };
}

// 右端は最新の値。押している間は薄くし、押した節の値は下の枠で読む（ファン評価 12/01: 2組の数字が並ぶ）
function EndLabels({ o, pts, xs, y, W, picked }) {
  const last = pts[pts.length - 1];
  const ends = endLabelLayout(
    o.series.filter((s) => has(last[s.key])).map((s) => ({ s, y: y(last[s.key]), px: xs[xs.length - 1].x })),
    { gap: 14, top: TOP, bottom: BOTTOM },
  );
  const R = o.right;
  return ends.map((e) => (
    <g key={e.s.key} className="tl-end" opacity={picked ? 0.35 : 1}>
      <line x1={e.px + 4} y1={e.y} x2={W - R + 8} y2={e.yy} className="tl-leader" />
      <text x={W - R + 11} y={e.yy + 4} className="mrt-end-name" style={{ fontWeight: 700, fill: e.s.color }}>
        {e.s.name}
      </text>
      <text x={W - R + 45} y={e.yy + 4} className="tl-end-value mrt-end-value" style={{ fontWeight: 700 }}>
        {last[e.s.key].toFixed(o.digits)}
        {o.endUnit}
      </text>
    </g>
  ));
}

// 図の下の決まった枠（押した点か、押す前は最新の点の値）
function PickFrame({ o, p }) {
  const { t } = useTranslation();
  const date = md(p.date);
  const detail = o.frameDetail?.(p, md);
  return (
    <div className="tl-pick" aria-live="polite">
      <p className="tl-pick-hint">{t("trendLegend.pickHint")}</p>
      <p className="tl-pick-label mrt-pick-label">{o.frameLabel ? o.frameLabel(date, p, md) : t("analysis.motor.rateFrameLabel", { date })}</p>
      <ul className="tl-pick-values" style={{ gridTemplateColumns: "1fr" }}>
        {o.series.map((s) => (
          <li key={s.key}>
            <span style={{ display: "inline-block", width: 14, height: 3, borderRadius: 2, background: s.color }} />
            {s.longName ?? s.name} <b>{valueText(t, s, p, o.digits, o.unit)}</b>
          </li>
        ))}
      </ul>
      {detail && <p className="tl-pick-hint mrt-pick-detail">{detail}</p>}
    </div>
  );
}

/**
 * @param {{data: Array<object>, series: Array<{key: string, name: string, longName?: string, runsKey?: string, color: string}>, ariaLabel: string}} props
 *   name は右端の札、longName は図の下の枠の名（出どころつき）。runsKey は走数の列
 *   data は推移の行（古い順、date は MM-DD）
 * @param {{lo: number, hi: number, ticks: number[]}} [props.axis] 縦軸（既定は率の rateAxis）
 * @param {boolean} [props.reversed] 小さい値ほど上（展示タイム）
 * @param {boolean} [props.everyRow] 行ごとに点（既定は値の変わった行だけ＝節ごと）
 * @param {number} [props.digits] 値の小数の桁（既定1）。目盛りは tickDigits（既定0）
 * @param {string} [props.unit] 値の単位（既定 %）。tickUnit（既定 %）は図のいちばん上の目盛りにだけ付ける
 * @param {(date: string, point: object, md: (mmdd: string) => string) => string} [props.frameLabel] 図の下の枠の見出し（date は M/D。既定は率の「節の初日の値」）
 * @param {(point: object, md: (mmdd: string) => string) => string|null} [props.frameDetail] 枠の値の下の1行（節の各日の値等）
 * @param {string} [props.endUnit] 右端の値の単位（既定なし）
 * @param {number} [props.left] 左の余白（目盛りの文の幅。既定30）・[props.right] 右の余白（右端の札。既定70）
 * @param {boolean} [props.fitWidth] 箱の幅いっぱいに描く（既定は幅 340 を最大 480px に伸ばす）
 */
export default function MotorRateTrendChart(props) {
  // PC の全幅の図は字を 13px に上げる（TrendLegend.css の .mrt--fit）ので、右端の値の幅と、左下の目盛りと日付の間をあける
  const pcFit = useMinWidth(1200) && Boolean(props.fitWidth);
  const base = { ...DEFAULTS, ...props };
  const o = pcFit ? { ...base, right: base.right + 8 } : base;
  const [boxRef, boxWidth] = useBoxWidth();
  const W = o.fitWidth && boxWidth ? Math.max(NARROW, Math.round(boxWidth)) : NARROW;
  const { pts, xs, axis, y, dots } = layoutOf(o, W);
  const { pick, setPick, onKeyDown } = useMeetPick(pts.length);
  const at = pick ?? pts.length - 1;
  const onClick = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) * W) / r.width;
    const k = xs.reduce((b, v, m) => (Math.abs(v.x - px) < Math.abs(xs[b].x - px) ? m : b), 0);
    setPick(k === pick ? null : k);
  };
  return (
    <div className={o.fitWidth ? "mrt mrt--fit" : "mrt"} ref={boxRef} style={o.fitWidth ? undefined : { maxWidth: 480 }}>
      <div className="tl-frame" tabIndex={0} role="group" aria-label={o.ariaLabel} onClick={onClick} onKeyDown={onKeyDown}>
        <svg className="mrt-svg" viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", overflow: "visible" }}>
          <Axis axis={axis} y={y} xs={xs} top={o.reversed ? axis.lo : axis.hi} tickUnit={o.tickUnit} tickDigits={o.tickDigits} everyRow={o.everyRow} g={{ W, L: o.left, R: o.right, xLabelY: pcFit ? H - 2 : H - 6 }} />
          {pts.map((p, k) => (
            <g key={p.date} className="mrt-pt" data-date={p.date} data-x={xs[k].x} />
          ))}
          {o.series.map((s) => (
            <Line key={s.key} s={s} pts={pts} xs={xs} y={y} dots={dots} at={at} />
          ))}
          {pick != null && <line x1={xs[at].x} x2={xs[at].x} y1={TOP} y2={BOTTOM} className="tl-pick-line" />}
          <EndLabels o={o} pts={pts} xs={xs} y={y} W={W} picked={pick != null} />
        </svg>
      </div>
      <PickFrame o={o} p={pts[at]} />
    </div>
  );
}
