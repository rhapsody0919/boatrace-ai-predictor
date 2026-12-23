/**
 * 6艇の勝率の推移を公式の期ごとの段で描く（2026-11-24 オーナー決定「勝率は期ごとの段」、モック3は
 * side-session-notes の mock-winrate-steps）。走ごとの線（TrendChart）と見た目をそろえる:
 * 選んだ艇だけ太線、右に艇の札と値、1・2号艇の縁。段の値を表す横を主役にし、期の変わり目の縦は細く薄く描く。
 * 期は1つおきに薄い帯を敷いて区切る（点線は縦の線と重なって見えないため。visual-designer 11/25）。
 * 横の札は算出期間、その下に選んだ艇の走数。記録の無い期は線を切る。
 * 押す（←→ Home End Esc）とその期に縦の点線を引き、図の下の決まった枠に6艇の勝率を出す（推移の図の共通の操作、
 * src/components/common/TrendLegend.jsx の TrendPickFrame。オーナー 12/01「凡例がわかりづらい…部品化で修正すべき」）
 */
import { useTranslation } from "react-i18next";
import { BOAT_COLORS } from "../../../utils/colors";
import { stepLabelParts } from "../../../pure/racerWinRateSteps.js";
import { Badge, GridLines } from "./TrendChart";
import { haloWidth } from "./trendChartGeom.js";
import { TrendBadge, TrendPickFrame } from "../../common/TrendLegend.jsx";
import { useChartWidth } from "./useChartWidth.js";

const H = 252;
const PAD = { l: 30, r: 66, t: 24, b: 48 };

function scaleOf(stepsByBoat, n, W, h) {
  const all = [...stepsByBoat.values()]
    .flat()
    .filter((s) => s && !s.mid) // 縦軸は公式の段だけで決める（走数の少ない集計中の値で軸が広がらないように）
    .map((s) => s.winRate);
  const lo = Math.floor(Math.min(...all) * 2) / 2 - 0.5;
  const hi = Math.ceil(Math.max(...all) * 2) / 2 + 0.25;
  const cw = (W - PAD.l - PAD.r) / n;
  // 当サイト集計の段は軸の外に出うるので、図の枠の中へ寄せる
  const y = (v) => Math.min(h - PAD.b, Math.max(PAD.t, PAD.t + (h - PAD.t - PAD.b) * (1 - (v - lo) / (hi - lo))));
  const ticks = [];
  for (let g = Math.ceil(lo); g <= hi; g += 1) ticks.push(g);
  return { x0: (i) => PAD.l + cw * i, cw, y, ticks };
}

// 横（値）と縦（期の変わり目）の道筋。記録の無い期で切る
function pathsOf(steps, x0, cw, y) {
  const out = { flat: "", rise: "", midFlat: "", midRise: "" };
  steps.forEach((s, i) => {
    if (!s) return;
    const prev = steps[i - 1];
    // 当サイト集計の段（mid）は点線で描くので、公式の段と別の道にする。公式の最後の段からの縦も点線の側
    const [flatKey, riseKey] = s.mid ? ["midFlat", "midRise"] : ["flat", "rise"];
    if (prev) out[riseKey] += ` M${x0(i)},${y(prev.winRate)} L${x0(i)},${y(s.winRate)}`;
    out[flatKey] += ` M${x0(i)},${y(s.winRate)} L${x0(i) + cw},${y(s.winRate)}`;
  });
  return out;
}

// 当サイト集計の段（点線）。1・2号艇の縁（白・黒の線がライト・ダークの地に溶けないように）は点線にも同じ間隔で付ける（ファン評価 12/23 P1）
function MidPaths({ boat, selected, w, midFlat, midRise }) {
  const halo = haloWidth(boat, selected, w);
  return (
    <g data-testid="rwm-mid" opacity={selected ? 1 : 0.7}>
      {(boat === 1 || boat === 2) && <path className="trc-halo" d={midFlat} fill="none" strokeWidth={halo} strokeDasharray="5 3" />}
      {boat === 1 && selected && (
        // 縦は細い点線のまま縁を付ける。縁の幅を halo にすると、丸い端で点が周期（4px）を超えて太い柱に見える（visual-designer 12/23 P1）
        <path className="trc-halo" d={midRise} fill="none" strokeWidth={2.4} strokeDasharray="1 3" strokeLinecap="round" />
      )}
      <path className="trc-stroke" d={midRise} fill="none" strokeWidth={selected ? 1.2 : 0.8} strokeDasharray="1 3" strokeLinecap="round" />
      <path className="trc-stroke" d={midFlat} fill="none" strokeWidth={w} strokeDasharray="5 3" />
    </g>
  );
}

function Steps({ steps, boat, selected, x0, cw, y }) {
  const { flat, rise, midFlat, midRise } = pathsOf(steps, x0, cw, y);
  const w = selected ? 3 : 1.4;
  // 選んだ1号艇は横と縦が別の道なので、端を四角にして外側の角で縁と白が欠けないようにする（visual-designer 12/12 P2）
  const cap = boat === 1 && selected ? "square" : undefined;
  return (
    <g className={`trc-line trc-line-${boat}`}>
      {(boat === 1 || boat === 2) && (
        <path className="trc-halo" d={flat} fill="none" strokeWidth={haloWidth(boat, selected, w)} strokeLinecap={cap} />
      )}
      {/* 選んだ1号艇の白い縦は縁が無いとライトの地に消えるので、縦にも縁を付ける（12/12） */}
      {boat === 1 && selected && (
        <path className="trc-halo" d={rise} fill="none" strokeWidth={haloWidth(boat, selected, w)} strokeLinecap={cap} />
      )}
      <path
        className="trc-stroke trc-rise"
        d={rise}
        fill="none"
        strokeWidth={selected ? w : 0.8}
        opacity={selected ? 1 : 0.45}
        strokeLinecap={cap}
      />
      <path className="trc-stroke" d={flat} fill="none" strokeWidth={w} strokeLinecap={cap} />
      {midFlat && <MidPaths boat={boat} selected={selected} w={w} midFlat={midFlat} midRise={midRise} />}
    </g>
  );
}

// 右端の値の札（TrendChart と同じ、重なれば下へずらして引き出し線）。
// 直前の期に記録が無い艇（休み明け等）も、記録のある最後の期の終わりから札を引く（ファン評価 11/25）
function EndLabels({ stepsByBoat, selected, xEndOf, y, W }) {
  const ends = [...stepsByBoat.entries()]
    .map(([boat, s]) => {
      const i = s.findLastIndex(Boolean);
      return { boat, last: s[i], xEnd: xEndOf(i) };
    })
    .filter((e) => e.last)
    .sort((a, b) => y(a.last.winRate) - y(b.last.winRate));
  let prev = -99;
  const lx = W - PAD.r + 14;
  return ends.map(({ boat, last, xEnd }) => {
    const py = y(last.winRate);
    const yy = Math.max(py, prev + 16);
    prev = yy;
    return (
      <g key={boat} className="tl-end">
        <circle
          cx={xEnd}
          cy={py}
          r={boat === selected ? 4.5 : 3}
          fill={BOAT_COLORS[boat].bg}
          stroke="#9ca3af"
        />
        <line
          x1={xEnd + 4}
          y1={py}
          x2={lx - 8}
          y2={yy}
          className="tl-leader"
        />
        <TrendBadge x={lx} y={yy} boat={boat} />
        <text
          x={lx + 10}
          y={yy + 4}
          className="tl-end-value"
          fontWeight={boat === selected ? 700 : 400}
        >
          {last.winRate.toFixed(2)}
        </text>
      </g>
    );
  });
}

// 期の札（算出期間の2行）と、選んだ艇の走数の行
// 太字の期は押した期（押す前は最新の期）。押した期と太字の期を食い違わせない（ファン評価 12/02 P2）
function PeriodAxis({ periods, sel, selected, x0, cw, at, h }) {
  const { t } = useTranslation();
  const base = h - PAD.b;
  return (
    <g>
      {periods.map((p, i) => {
        const { from, to, month } = stepLabelParts(p);
        const cx = x0(i) + cw / 2;
        const cls = `trc-tick${i === at ? " trc-latest" : ""}`;
        const s = sel[i];
        return (
          <g key={p.calcFrom}>
            <text x={cx} y={base + 14} className={cls} textAnchor="middle">
              {t("basicInfo.trend.stepFrom", { from })}
            </text>
            <text x={cx} y={base + 27} className={cls} textAnchor="middle">
              {p.mid === "current" ? t("basicInfo.trend.midTick") : month === null ? to : t("basicInfo.trend.stepMonth", { month })}
            </text>
            <text x={cx} y={base + 42} className={cls} textAnchor="middle">
              {s
                ? t("basicInfo.trend.starts", { n: s.starts ?? "—" })
                : t("basicInfo.trend.noRecord")}
            </text>
          </g>
        );
      })}
      <Badge cx={8} cy={base + 38} boat={selected} r={6} />
      <text x={15} y={base + 42} className="trc-axisnote">
        {t("basicInfo.trend.startsLabel")}
      </text>
    </g>
  );
}

// 押した期の枠の1行: 期の札（算出期間）と6艇のその期の勝率（記録なしは —）
function pickRowOf(t, period, stepsByBoat, k) {
  const { from, to, month } = stepLabelParts(period);
  return {
    label: `${t("basicInfo.trend.stepFrom", { from })}${month === null ? to : t("basicInfo.trend.stepMonth", { month })}${period.mid ? t("basicInfo.trend.midPickSuffix") : ""} ${t("basicInfo.metrics.winRate")}`,
    items: [...stepsByBoat.keys()]
      .sort((a, b) => a - b)
      .map((boat) => ({
        boat,
        value: stepsByBoat.get(boat)[k]?.winRate.toFixed(2) ?? "—",
      })),
  };
}

// height は図の高さ（下の期と走数の2行の分を含む）。既定は今までの 252。基本情報タブは低くする（推移を今の値の下に並べるため）
export default function WinRateStepChart({
  stepsByBoat,
  periods,
  selected,
  height = H,
}) {
  const { t } = useTranslation();
  const [ref, W] = useChartWidth();
  const n = periods.length;
  const { x0, cw, y, ticks } = scaleOf(stepsByBoat, n, W, height);
  const order = [...stepsByBoat.keys()].filter((b) => b !== selected);
  if (stepsByBoat.has(selected)) order.push(selected);
  const xs = periods.map((_, i) => x0(i) + cw / 2);
  const rowOf = (k) => pickRowOf(t, periods[k], stepsByBoat, k);
  const plot = (pickI) => (
    <svg
      ref={ref}
      className="trc-svg"
      viewBox={`0 0 ${W} ${height}`}
      role="img"
      aria-label={t("basicInfo.trend.winRateTitle")}
    >
      {periods.map((p, i) =>
        i % 2 === 0 ? (
          <rect
            key={p.calcFrom}
            x={x0(i)}
            y={PAD.t}
            width={cw}
            height={height - PAD.t - PAD.b}
            className="trc-band"
          />
        ) : null,
      )}
      <GridLines
        ticks={ticks}
        y={y}
        x1={PAD.l}
        x2={W - PAD.r}
        label={(g) => g.toFixed(1)}
      />
      <text x={PAD.l - 4} y={PAD.t - 6} className="trc-tick" textAnchor="end">
        {t("basicInfo.metrics.winRate")}
      </text>
      <PeriodAxis
        periods={periods}
        sel={stepsByBoat.get(selected) ?? []}
        selected={selected}
        x0={x0}
        cw={cw}
        at={pickI ?? periods.length - 1}
        h={height}
      />
      {order.map((boat) => (
        <Steps
          key={boat}
          steps={stepsByBoat.get(boat)}
          boat={boat}
          selected={boat === selected}
          x0={x0}
          cw={cw}
          y={y}
        />
      ))}
      {pickI != null && (
        <line
          x1={xs[pickI]}
          x2={xs[pickI]}
          y1={PAD.t}
          y2={height - PAD.b}
          className="tl-pick-line"
        />
      )}
      {/* 右端は最新の期の値。押している間は薄くし、押した期の値は下の枠で読む */}
      <g opacity={pickI != null ? 0.35 : 1}>
        <EndLabels
          stepsByBoat={stepsByBoat}
          selected={selected}
          xEndOf={(i) => x0(i + 1)}
          y={y}
          W={W}
        />
      </g>
    </svg>
  );
  return (
    <TrendPickFrame
      xs={xs}
      width={W}
      resetKey={periods.at(-1)?.calcFrom ?? periods.length}
      ariaLabel={t("basicInfo.trend.winRateTitle")}
      rowOf={rowOf}
    >
      {plot}
    </TrendPickFrame>
  );
}
