/**
 * 6艇の推移の線（オーナー 2026-11-24 承認のモック改訂3、docs/reference/design-system.md「表とグラフ」7）。
 * 横は各艇の走の順で右端が最新。選んだ艇だけ太線にし、その艇の日付の目盛りと休みの印を出す。
 * 偶然の幅の帯は付けない（オーナー決定）。軸は0から始めず値の幅に上下の余白を足す。
 * 見た目（trc- のクラス）は TrendChart.css。読み込みは使う側（BasicInfoTrend）が持つ。
 */
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { BOAT_COLORS } from "../../../utils/colors";
import { trendGapIndexes } from "../../../pure/racerTrendSeries.js";
import { trendScaleOf } from "../../../pure/trendMetricScale.js";
import { useChartWidth } from "./useChartWidth.js";
import TrendTooltip from "./TrendTooltip";
import { useChartPick } from "./useChartPick.js";
import { Badge, Line, EndLabels } from "./TrendChartLines.jsx";
import { H, PAD, BAND, FLAG_Y, fmtValue } from "./trendChartGeom.js";

// 勝率の段・モーターの推移が使う（線の部品は TrendChartLines.jsx）
export { Badge };

// 今節の走の図で、1走目を軸から離す幅（下の行の「まわり足」等の見出しが点の列と重ならない）
const ALIGN_START_INSET = 18;

const slash = (date) => `${Number(date.slice(5, 7))}/${date.slice(8, 10)}`;

const UNIT_LABEL_END = 120;

function scaleOf(seriesByBoat, scale, W, extraValues = []) {
  // 値の無い点（フライング・出遅れ等。印だけ描く）は尺度に入れない。extraValues は重ね書きの値（会場平均など）
  const all = [
    ...[...seriesByBoat.values()].flat().map((p) => p.value),
    ...extraValues,
  ].filter((v) => v !== null && v !== undefined);
  const { step } = scale;
  // 記号の帯。bandIfAny の尺度（R-45）は記号の走があるときだけ取る（低い図で描く所を削らない）
  const band =
    scale.flags &&
    (!scale.bandIfAny ||
      [...seriesByBoat.values()].some((s) => s.some((p) => p.flag)))
      ? BAND
      : 0;
  // 図の高さ。尺度が height を持てばそれ（今節の詳細の小さな線 R-45 は低い）
  const h = scale.height ?? H;
  // 負にならない指標（ST）は 0 より下に伸ばさない
  const lo = Math.max(
    scale.min ?? -Infinity,
    Math.floor(Math.min(...all) / step) * step - step,
  );
  const hi = Math.ceil(Math.max(...all) / step) * step + step;
  const n = Math.max(...[...seriesByBoat.values()].map((s) => s.length));
  // 平均ST は小さいほど良いので上に描く
  const y = (v) => {
    const r = (v - lo) / (hi - lo);
    // 印の帯（F・L）がある尺度は、値の線をその下から描く
    const top = PAD.t + band;
    return top + (h - top - PAD.b) * (scale.invert ? r : 1 - r);
  };
  // 右端（最新）をそろえる。点の少ない艇は左を空ける。alignStart（今節の走）は各艇の1走目を左にそろえ、
  // 下の行の見出しの分だけ左を空ける
  const inset = scale.alignStart ? ALIGN_START_INSET : 0;
  const x = (i, len) =>
    PAD.l +
    inset +
    ((W - PAD.l - inset - PAD.r) * (scale.alignStart ? i : n - len + i)) /
      Math.max(1, n - 1);
  // 日付の横軸（今節タブの6艇の推移 R-43）: 点が横の位置 xr（0〜1）を持てば、走の順でなくその位置に置く。
  // 艇ごとに同じ日の点が同じ縦の列に並ぶ。xr の無い点は今までどおり
  const at = (r) => PAD.l + inset + (W - PAD.l - inset - PAD.r) * r;
  const xFor = (pts) => (i, len) =>
    pts[i]?.xr == null ? x(i, len) : at(pts[i].xr);
  const { tickStep } = scale;
  const ticks = [];
  for (
    let g = Math.ceil(lo / tickStep) * tickStep;
    g <= hi + 1e-9;
    g += tickStep
  )
    ticks.push(g);
  return { x, y, ticks, n, at, xFor, h };
}

/** 横の目盛りの線と左の数字（走ごとの線と勝率の段で共通） */
export function GridLines({ ticks, y, x1, x2, label }) {
  return ticks.map((g) => (
    <g key={g}>
      <line x1={x1} x2={x2} y1={y(g)} y2={y(g)} className="trc-grid" />
      <text x={x1 - 4} y={y(g) + 4} className="trc-tick" textAnchor="end">
        {label(g)}
      </text>
    </g>
  ));
}

// 縦軸の目盛りと頭の単位
function ValueAxis({ ticks, y, W, scale, t }) {
  return (
    <>
      <GridLines
        ticks={ticks}
        y={y}
        x1={PAD.l}
        x2={W - PAD.r}
        label={(g) =>
          // 目盛りの数字を間引く尺度（ST の 0.05 刻み）は、線は残して数字だけ1つおきに出す
          scale.labelEvery &&
          Math.round(g / scale.tickStep) % scale.labelEvery !== 0
            ? ""
            : fmtValue(g, scale.tickDigits, scale)
        }
      />
      {/* 平均ST は「秒（上ほど速い）」と向きも書く（visual-designer 11/24） */}
      <text
        x={scale.unitKey ? 2 : PAD.l - 4}
        y={PAD.t - 6}
        className="trc-tick"
        textAnchor={scale.unitKey ? "start" : "end"}
      >
        {scale.unitKey ? t(scale.unitKey) : scale.unit}
      </text>
    </>
  );
}

// 日付の横軸の目盛り（xTicks を渡す図だけ。走の順の目盛りの代わり）
function DateAxis({ xTicks, at, h }) {
  return xTicks.map((k) => (
    <text
      key={`${k.xr}-${k.label}`}
      x={at(k.xr)}
      y={h - 18}
      className="trc-tick trc-day"
      textAnchor="middle"
    >
      {k.label}
    </text>
  ));
}

// 横の目盛り。日付の横軸（xTicks）か、選んだ艇の走の日付・「最新」・休みの印
function XAxis({ xTicks, at, ...rest }) {
  return xTicks ? (
    <DateAxis xTicks={xTicks} at={at} h={rest.h} />
  ) : (
    <SelectedAxis {...rest} />
  );
}

// 描く順。選んだ艇を最後に描いて上に出す
function drawOrder(seriesByBoat, selected) {
  const order = [...seriesByBoat.keys()].filter((b) => b !== selected);
  if (seriesByBoat.has(selected)) order.push(selected);
  return order;
}

// 選んだ艇の日付の目盛り・「最新」・休みの印
function SelectedAxis({ sel, selected, x, W, runAxisKey, n, h, hasUnitLabel }) {
  const { t } = useTranslation();
  if (sel.length === 0) return null;
  // 今節の走の図は日付でなく「N走」（艇ごとに走ったレースは違う。日は図の下の行）
  if (runAxisKey)
    return (
      <g>
        {Array.from({ length: n }, (_, i) => (
          <text
            key={i}
            x={x(i, n)}
            y={h - 18}
            className="trc-tick"
            textAnchor="middle"
          >
            {t(runAxisKey, { n: i + 1 })}
            {/* 選んだ艇の最後の走（このレースの前走）は目盛りの下の2行目に「前走」。右端の値を、このレースの値と
                取り違えない（G1 束8 R-119、オーナー承認 2026-12-01）。同じ行に「7走（前走）」と書くと隣の目盛りに
                重なった（ファン評価 2026-12-01 の P1）。runAxisKey は今節の走の図だけが持つ */}
            {i === sel.length - 1 && (
              <tspan x={x(i, n)} dy="1.15em" className="trc-tick-prev">
                {t("beforeInfo.prevAbbrev")}
              </tspan>
            )}
          </text>
        ))}
      </g>
    );
  const marks = [
    0,
    Math.floor(sel.length / 3),
    Math.floor((sel.length * 2) / 3),
  ];
  return (
    <g>
      {marks.map((i) => (
        <text
          key={i}
          x={x(i, sel.length)}
          y={h - 18}
          className="trc-tick"
          textAnchor="middle"
        >
          {slash(sel[i].date)}
        </text>
      ))}
      <text
        x={W - PAD.r}
        y={h - 18}
        className="trc-tick trc-latest"
        textAnchor="middle"
      >
        {t("basicInfo.trend.latest")}
      </text>
      <Badge cx={PAD.l + 6} cy={h - 6} boat={selected} r={6} />
      <text x={PAD.l + 16} y={h - 2} className="trc-axisnote">
        {t("basicInfo.trend.axisNote")}
      </text>
      {trendGapIndexes(sel).map((i, k, all) => {
        const gx = (x(i - 1, sel.length) + x(i, sel.length)) / 2;
        // 前の空きの札と近い（70 より狭い）ときは1段下げる（くっついて1本の帯に読めた。visual-designer 11/26）
        const prev = k > 0 ? all[k - 1] : null;
        const gxPrev = prev
          ? (x(prev - 1, sel.length) + x(prev, sel.length)) / 2
          : -Infinity;
        // 縦軸の頭の字（「秒（上ほど速い）」）は左端から約 100 まで（英語は約 120）伸びる。札（gx-40 から）が左寄りだと
        // その字に重なる（375px の ST の履歴、34日あき）ので、そのときも1段下げる
        const nearUnit = hasUnitLabel && gx - 40 < UNIT_LABEL_END;
        const dy = (gx - gxPrev < 70 && k % 2 === 1) || nearUnit ? 12 : 0;
        return (
          <g key={i}>
            <line
              x1={gx}
              x2={gx}
              y1={PAD.t + dy}
              y2={h - PAD.b}
              className="trc-gap"
            />
            <Badge cx={gx - 40} cy={PAD.t - 8 + dy} boat={selected} r={6} />
            <text x={gx - 31} y={PAD.t - 4 + dy} className="trc-axisnote">
              {t("basicInfo.trend.gap", { days: sel[i].gapDays })}
            </text>
          </g>
        );
      })}
    </g>
  );
}

// 選んだ点の縦の点線と印、点を選ぶ当たりの面（図の中の全面、透明）。縦のスクロールは指に任せる
function PickLayer({ picked, px, y, selected, W, pointer, scale }) {
  const h = scale.height ?? H;
  return (
    <>
      {picked && (
        <g className="trc-pick">
          <line
            x1={px}
            x2={px}
            y1={PAD.t}
            y2={h - PAD.b}
            className="trc-pick-line"
          />
          {/* 値の無い走は印の帯がある尺度だけ帯に印。点の中に着順を描く尺度は着順を隠さない外の輪だけ */}
          {(picked.value != null || scale.flags) && (
            <circle
              cx={px}
              cy={picked.value == null ? FLAG_Y : y(picked.value)}
              r={scale.dotLabel ? 12 : 7.5}
              className="trc-pick-ring"
            />
          )}
          {(picked.value != null || scale.flags) && !scale.dotLabel && (
            <circle
              cx={px}
              cy={picked.value == null ? FLAG_Y : y(picked.value)}
              r={6}
              fill={BOAT_COLORS[selected].bg}
              className="trc-pick-dot"
            />
          )}
        </g>
      )}
      <rect
        className="trc-hit"
        x={PAD.l}
        y={PAD.t}
        width={W - PAD.l - PAD.r}
        height={h - PAD.t - PAD.b}
        fill="transparent"
        {...pointer}
      />
    </>
  );
}

// 選んだ艇の点を拾う（吹き出しの点と横の位置）
function useSelectedPick(sel, xSel, selected, W, compact) {
  const boxRef = useRef(null);
  const { pick, close, handlers } = useChartPick({
    xs: sel.map((_, i) => xSel(i, sel.length)),
    key: selected,
    W,
    boxRef,
  });
  // 押す前は最新の点（いちばん右）を出し、印を付ける。押せば押した点に替わる（取りまとめ 12/01）。
  // 小さな線（compact）は押したときだけ、前と同じく図の箱の中に出す（形を一目で見る図に枠が重かった。ファン評価 12/01）
  const i = pick ? pick.i : compact ? -1 : sel.length - 1;
  return {
    boxRef,
    close,
    pointer: handlers,
    shown: sel[i] ?? null,
    shownPx: xSel(i, sel.length),
    pinned: Boolean(pick?.pinned),
    latest: !pick,
  };
}

// 押した点の値を出す図の下の決まった枠。押す前は最新の点を出すので、押しても下の部品を動かさない
// （推移の図の共通の形、オーナー 2026-12-01 承認。浮く吹き出しは 375px で図を隠した）。
// 頭に今日の艇の札を置き、どの艇の選手の走かを示す（中の「2号艇→2コース」はその走の艇番。ファン評価 12/01 P1）
// 艇の札は6艇の図だけ（選手ページの1本の線には今日の艇が無い。ファン評価 3周目）
// hint=false は頭の「図を押すと…」の行を出さない（モータ情報タブ。その説明は見出しの「?」の中、取りまとめ 12/01）
export function TipSlot({ boat, children, hint = true }) {
  const { t } = useTranslation();
  const c = BOAT_COLORS[boat];
  return (
    <div className="trc-tipslot">
      {hint && (
        <p className="trc-tiphint">
          {c && (
          <span
            className="trc-tipboat"
            style={{ background: c.bg, color: c.text }}
          >
            {boat}
          </span>
        )}
          {t(c ? "trendLegend.runHint" : "trendLegend.pickHint")}
        </p>
      )}
      {children}
    </div>
  );
}

/**
 * @param {{ seriesByBoat: Map<number, Array<object>>, metric: string, selected: number,
 *   scale?: ReturnType<typeof trendScaleOf>, label?: string,
 *   renderOver?: (g: {x: Function, y: Function, W: number, pad: object, sel: Array<object>}) => any,
 *   renderBelow?: (g: {x: Function, W: number, pad: object, sel: Array<object>}) => any }} props
 *   scale を渡さなければ metric の既定の尺度。label は図の読み上げの名前（無ければ基本情報の題）。
 *   renderOver は線の下に重ねる SVG、renderBelow は図の下に描く物（どちらも図と同じ横の座標 x(i, len)）。
 *   renderOver の x は選んだ艇の点の横位置（日付の横軸では点の xr、無ければ走の順）
 *   extraValues は縦軸の範囲に含める重ね書きの値、lineClass は線の g に足すクラス（使う側の試験の当て先）。
 *   extraHeight は図の下に足す高さで、renderOver が y >= h に同じ svg の中で描く（今節の足の走の行）。
 *   xTicks（[{xr, label}]）は日付の横軸の目盛り。点の xr（0〜1）と breakBefore（走らない日をまたぐ）と組で使う
 */
export default function TrendChart({
  seriesByBoat,
  metric,
  selected,
  scale = trendScaleOf(metric),
  label,
  renderOver,
  renderBelow,
  extraValues,
  lineClass,
  extraHeight = 0,
  xTicks,
  compactTip = false,
}) {
  const { t } = useTranslation();
  const [ref, W] = useChartWidth();
  const { x, y, ticks, n, at, xFor, h } = scaleOf(
    seriesByBoat,
    scale,
    W,
    extraValues,
  );
  const sel = seriesByBoat.get(selected) ?? [];
  const xSel = xFor(sel);
  const order = drawOrder(seriesByBoat, selected);
  const { boxRef, close, pointer, shown, shownPx, pinned, latest } =
    useSelectedPick(sel, xSel, selected, W, compactTip);
  const tip = shown && (
    <TrendTooltip
      point={shown}
      metric={metric}
      scale={scale}
      leftPct={(shownPx / W) * 100}
      pinned={pinned}
      onClose={close}
      latest={latest}
    />
  );
  return (
    <div ref={boxRef}>
      <div className="trc-chartbox">
        <svg
          ref={ref}
          className="trc-svg"
          viewBox={`0 0 ${W} ${h + extraHeight}`}
          role="img"
          aria-label={
            label ??
            t("basicInfo.trend.title", {
              metric: t(`basicInfo.metrics.${metric}`),
            })
          }
        >
          <ValueAxis ticks={ticks} y={y} W={W} scale={scale} t={t} />
          <XAxis
            {...{ xTicks, at, sel, selected, x, W, n, h }}
            runAxisKey={scale.runAxisKey}
            hasUnitLabel={Boolean(scale.unitKey)}
          />
          {/* 使う側が線の下に重ねる物（会場平均の線など）。座標は図と同じ */}
          {renderOver?.({ x: xSel, y, W, h, pad: PAD, sel })}
          {order.map((boat) => (
            <Line
              key={boat}
              points={seriesByBoat.get(boat)}
              boat={boat}
              selected={boat === selected}
              x={xFor(seriesByBoat.get(boat))}
              y={y}
              scale={scale}
              lineClass={lineClass}
            />
          ))}
          <EndLabels
            seriesByBoat={seriesByBoat}
            selected={selected}
            xFor={xFor}
            y={y}
            scale={scale}
            W={W}
          />
          <PickLayer
            picked={shown}
            px={shownPx}
            y={y}
            selected={selected}
            W={W}
            pointer={pointer}
            scale={scale}
          />
        </svg>
        {renderBelow?.({ x, W, pad: PAD, sel })}
        {compactTip && tip}
      </div>
      {!compactTip && (
        <TipSlot boat={seriesByBoat.size > 1 ? selected : null}>{tip}</TipSlot>
      )}
    </div>
  );
}
