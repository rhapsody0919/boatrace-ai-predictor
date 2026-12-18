/**
 * 推移の線の図の共通の凡例と操作（2026-12-01、オーナー「凡例がわかりづらい…部品化で修正すべき」、visual-designer の案）。
 * 図の形（線・段・尺度）は図ごとに持ち、そろえるのは凡例・押したときの出し方・線の色だけ。
 * - TrendBadge: 艇番の丸い札（BoatBadge と同じ丸。図の外の艇を選ぶ札とも同じ形）
 * - TrendSeries: 1本の線と点。色はテーマごとの CSS（TrendLegend.css の .tl-s-N）
 * - EndLegend: 線の右端に札と最後の値。重なれば endLabelLayout で下へずらす
 * - TrendPickFrame: 押す・←→・Home・End・Esc で時点を選び、その時点の値を図の下の決まった枠に出す
 *   （浮く吹き出しは 375px で図の約7割を隠した）
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { BOAT_COLORS } from "../../utils/colors";
import { endLabelLayout } from "../../pure/endLabelLayout.js";
import "./TrendLegend.css";

export function TrendBadge({ x, y, boat, r = 7 }) {
  const c = BOAT_COLORS[boat];
  return (
    <g className="tl-badge">
      <circle cx={x} cy={y} r={r} fill={c.bg} stroke="var(--border-hairline)" />
      <text x={x} y={y + 3.5} textAnchor="middle" fill={c.text}>
        {boat}
      </text>
    </g>
  );
}

/**
 * segments は "x,y" の並びの配列（記録の無い所で線を切る）、dots は点の [x, y]。
 * 艇でない系列（会場のモーター等、BOA-1744）は boat の代わりに tone（hi1〜hi5・lo1〜lo5・muted）で色を選ぶ。
 * picked は選んだ1本（太く濃く）、dim はほかの線（薄く。選びがあるときだけ）
 */
export function TrendSeries({ boat, tone, segments, dots = [], picked = false, dim = false }) {
  return (
    <g className={`tl-s tl-s-${tone ?? boat}${picked ? " is-picked" : ""}${dim ? " is-dim" : ""}`} data-boat={boat}>
      {segments.map((pts) => (
        <g key={pts[0]}>
          {/* 縁は path、芯は polyline（1号艇・2号艇・5号艇はテーマごとに縁で見分ける） */}
          <path className="tl-edge" d={`M${pts.join("L")}`} />
          <polyline className="tl-core" points={pts.join(" ")} />
        </g>
      ))}
      {dots.map(([cx, cy]) => (
        <circle key={cx} className="tl-dot" cx={cx} cy={cy} r="2.8" />
      ))}
    </g>
  );
}

// 札: 艇は丸い札、艇でない系列（号機等）は tone の色の数字（BOA-1744）
function EndMark({ e, x0 }) {
  if (e.boat != null) return <TrendBadge x={x0} y={e.yy} boat={e.boat} />;
  return (
    <text x={x0 - 7} y={e.yy + 4} className={`tl-s-${e.tone} tl-end-mark`}>
      {e.label}
    </text>
  );
}

/**
 * 線の右端の札。items は { boat, px, y, value }（px・y は線の最後の点）。x0 は札の丸の中心の横の位置
 * 艇でない系列は boat の代わりに { label, tone } と、群（group、例 上位・下位）と副の文字（sub）を持てる。
 * groupGap は群の間を余計にあける幅。valueClassName は図ごとの試験が値の文字を探すための名。
 * items の picked・dim は選んだ系列とほかの系列の見え方、onPick は札を押したときに系列の label を受ける
 */
export function EndLegend({ items, x0, top, bottom, groupGap = 0, gap = 14, valueClassName = "", onPick }) {
  return endLabelLayout(items, { gap, top, bottom, groupGap }).map((e) => (
    // 札を押すとその系列を選ぶ（onPick）。図の枠の「押した時点」には伝えない
    <g
      key={e.boat ?? e.label}
      className={`tl-end${e.picked ? " is-picked" : ""}${e.dim ? " is-dim" : ""}${onPick ? " is-pickable" : ""}`}
      onClick={onPick ? (ev) => { ev.stopPropagation(); onPick(e.label); } : undefined}
    >
      {/* 押せる範囲: 札の字の左から値の右までと、前後の札との間の半分（透明）。指で外しにくいので広く取る */}
      {onPick && <rect x={x0 - 22} y={e.yy - gap / 2} width={96} height={gap} fill="transparent" />}
      <line
        x1={e.px + 3}
        y1={e.y}
        x2={x0 - 9}
        y2={e.yy}
        className="tl-leader"
      />
      <EndMark e={e} x0={x0} />
      <text
        x={x0 + (e.boat != null ? 10 : 12)}
        y={e.yy + 4}
        className={`tl-end-value ${valueClassName}`}
      >
        {e.value}
        {e.sub && <tspan className="tl-end-sub"> {e.sub}</tspan>}
      </text>
    </g>
  ));
}

/** 押した時点の値の枠。高さは押す前から取り、押しても下の部品を動かさない */
function PickRow({ label, items }) {
  const { t } = useTranslation();
  return (
    <div className="tl-pick" aria-live="polite">
      {label == null ? (
        <p className="tl-pick-hint">{t("trendLegend.pickHint")}</p>
      ) : (
        <>
          <p className="tl-pick-label">{label}</p>
          <ul className="tl-pick-values">
            {items.map((it) => (
              <li key={it.boat ?? it.label} className={it.groupStart ? "tl-pick-break" : undefined}>
                {it.boat != null ? (
                  <span
                    className="tl-pick-badge"
                    style={{
                      background: BOAT_COLORS[it.boat].bg,
                      color: BOAT_COLORS[it.boat].text,
                    }}
                  >
                    {it.boat}
                  </span>
                ) : (
                  <b className={`tl-s-${it.tone} tl-pick-mark`}>{it.label}</b>
                )}
                {it.value}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/**
 * 押せる図の枠と、その下の押した時点の値の枠。children(i) は選んだ時点の番号（無ければ null）を受けて図を返す。
 * xs は各時点の横の座標、width は座標の幅（図は枠の幅いっぱいに描く）。rowOf(i) は { label, items }。
 * 押す・←→・Home・End で時点を選び、同じ時点をもう一度押すか Esc で閉じる。resetKey が変われば選びを捨てる
 */
export function TrendPickFrame({
  xs,
  width,
  resetKey,
  ariaLabel,
  rowOf,
  children,
}) {
  const [st, setSt] = useState({ key: resetKey, i: null });
  const i = st.key === resetKey ? st.i : null;
  const set = (v) => setSt({ key: resetKey, i: v });
  const last = xs.length - 1;
  const keys = {
    ArrowLeft: () => (i == null ? last : Math.max(0, i - 1)),
    ArrowRight: () => (i == null ? 0 : Math.min(last, i + 1)),
    Home: () => 0,
    End: () => last,
    Escape: () => null,
  };
  const onClick = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) * width) / r.width;
    const k = xs.reduce(
      (b, x, n) => (Math.abs(x - px) < Math.abs(xs[b] - px) ? n : b),
      0,
    );
    set(k === i ? null : k);
  };
  const onKeyDown = (e) => {
    if (!keys[e.key]) return;
    e.preventDefault();
    set(keys[e.key]());
  };
  return (
    <>
      <div
        className="tl-frame"
        tabIndex={0}
        role="group"
        aria-label={ariaLabel}
        onClick={onClick}
        onKeyDown={onKeyDown}
      >
        {children(i)}
      </div>
      <PickRow {...(i == null ? { label: null, items: [] } : rowOf(i))} />
    </>
  );
}
