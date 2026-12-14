/**
 * 推移の図（TrendChart）の線と右端の札。図の大きさの関所（1ファイル400行）のため TrendChart.jsx から分けた。
 * 尺度（src/pure/trendMetricScale.js）の flags・dimOthers・dots・dropZero で、走ごとの生の値の図（R-36 の ST、11/26）
 * だけ見え方を変える。率・平均ST の図は今までどおり。
 */
import { BOAT_COLORS } from "../../../utils/colors";
import { endLabelLayout } from "../../../pure/endLabelLayout.js";
import { H, PAD, FLAG_Y, fmtValue, haloWidth } from "./trendChartGeom.js";

export function Badge({ cx, cy, boat, r = 7 }) {
  const c = BOAT_COLORS[boat];
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={c.bg} stroke="#9ca3af" />
      <text
        className="trc-badge-num"
        x={cx}
        y={cy + r / 2}
        fontSize={r + 2}
        fontWeight="700"
        textAnchor="middle"
        fill={c.text}
      >
        {boat}
      </text>
    </g>
  );
}

// 値の無い点で線を切る（フライング・出遅れの走など）。breakBefore の点（日付の横軸で走らない日をまたぐ）の前でも切る
function segmentsOf(points, x, y) {
  const segs = [[]];
  points.forEach((p, i) => {
    if (p.breakBefore) segs.push([]);
    if (p.value === null || p.value === undefined) segs.push([]);
    else segs[segs.length - 1].push(`${x(i, points.length)},${y(p.value)}`);
  });
  return segs.filter((g) => g.length > 0).map((g) => g.join(" "));
}

// 値の無い走を挟む前後を点線でつなぐ区間（今節の走の図、BOA-885 承認のモック）
function bridgesOf(points, x, y) {
  const idx = points.flatMap((p, i) => (p.value == null ? [] : [i]));
  const at = (i) => `${x(i, points.length)},${y(points[i].value)}`;
  return idx.slice(1).flatMap((to, k) => {
    const from = idx[k];
    return to - from > 1 ? [`${at(from)} ${at(to)}`] : [];
  });
}

// 選んだ艇の点の中の着順（1着は金）。着順の無い走は点だけ
function DotMarks({ points, boat, x, y }) {
  return points.map((p, i) =>
    p.value == null ? null : (
      <g key={`m${p.raceId}`} className="trc-mark">
        <circle
          cx={x(i, points.length)}
          cy={y(p.value)}
          r={9}
          className="trc-mark-dot"
          stroke={BOAT_COLORS[boat].bg}
        />
        <text
          x={x(i, points.length)}
          y={y(p.value) + 4}
          textAnchor="middle"
          className={p.mark === 1 ? "trc-mark-text is-win" : "trc-mark-text"}
        >
          {p.mark ?? "—"}
        </text>
      </g>
    ),
  );
}

// 帯の印。選んだ艇は艇の色の枠の札、ほかの艇は小さな点（線の切れ目の理由を見せる）
function Flags({ points, boat, selected, x, scale }) {
  // 艇を選んでいない図（dimOthers が false）は、F・L の札を全部の艇に艇の色の枠で出す（薄い点だと見落とす）
  const tagged = selected || scale.dimOthers === false;
  return points.map((p, i) =>
    p.flag ? (
      tagged ? (
        <g key={p.raceId} className={`trc-flag trc-flag-${p.flag}`}>
          {/* 艇を選んでいない図は札に艇番も入れる（1号艇の白・2号艇の黒の枠は地に溶け、誰の F か枠の色だけでは読めない） */}
          <rect
            x={x(i, points.length) - (selected ? 6 : 11)}
            y={FLAG_Y - 7}
            width={selected ? 12 : 22}
            height={14}
            rx={3}
            className="trc-flag-tag"
            stroke={BOAT_COLORS[boat].bg}
          />
          <text x={x(i, points.length)} y={FLAG_Y + 4} textAnchor="middle">
            {selected ? p.flag : `${boat}${p.flag}`}
          </text>
        </g>
      ) : (
        <circle
          key={p.raceId}
          cx={x(i, points.length)}
          cy={FLAG_Y}
          r={2}
          fill={BOAT_COLORS[boat].bg}
          opacity={0.4}
        />
      )
    ) : null,
  );
}

// 選んだ艇の点（走ごとの生の値の図）
// dotR（尺度）を持つ図は点を大きくし、灰の輪で線と地から切り離す（1艇だけの低い図 R-45。線と同じ色の艇・
// 地と同じ色の艇の点が溶けた）
function Dots({ points, boat, x, y, scale }) {
  return points.map((p, i) =>
    p.value == null ? null : (
      <circle
        key={`d${p.raceId}`}
        cx={x(i, points.length)}
        cy={y(p.value)}
        className="trc-dot"
        r={scale.dotR ?? 2}
        fill={BOAT_COLORS[boat].bg}
        stroke={scale.dotR ? "var(--text-secondary)" : "#9ca3af"}
        strokeWidth={scale.dotR ? 1.5 : 0.5}
      />
    ),
  );
}

function Bridges({ points, x, y, w }) {
  return bridgesOf(points, x, y).map((d) => (
    <polyline
      key={`b${d}`}
      className="trc-stroke trc-bridge"
      points={d}
      fill="none"
      strokeWidth={w}
      strokeDasharray="3 4"
    />
  ));
}

// 線の g の印。1走ごとの生の値は6本が重なって塊になるので、選んでいない艇を薄くする（visual-designer 11/26）。
// lineClass は使う側の試験・撮影の当て先（今節の足の mft-series）。選んだ艇に is-active
function lineAttrs(boat, selected, scale, lineClass) {
  const dim = Boolean(scale.dimOthers && !selected);
  const extra = lineClass ? ` ${lineClass}${selected ? " is-active" : ""}` : "";
  return {
    dim,
    attrs: {
      className: `trc-line trc-line-${boat}${extra}`,
      "data-boat": lineClass ? boat : undefined,
      opacity: dim ? 0.35 : undefined,
    },
  };
}

// 1号艇の白・2号艇の黒は地に溶けるので縁を付ける。薄くした艇は dimHalo の尺度だけ。

function Halo({ segs, boat, dim, scale, w, selected }) {
  if ((boat !== 1 && boat !== 2) || (dim && !scale.dimHalo)) return null;
  return segs.map((d) => (
    <polyline
      key={`h${d}`}
      className="trc-halo"
      points={d}
      fill="none"
      strokeWidth={haloWidth(boat, selected, w)}
    />
  ));
}

export function Line({ points, boat, selected, x, y, scale, lineClass }) {
  const segs = segmentsOf(points, x, y);
  const w = selected ? (scale.strokeW ?? 3) : 1.4;
  const { dim, attrs } = lineAttrs(boat, selected, scale, lineClass);
  return (
    <g {...attrs}>
      <Halo segs={segs} boat={boat} dim={dim} scale={scale} w={w} selected={selected} />
      {segs.map((d) => (
        <polyline
          key={d}
          className="trc-stroke"
          points={d}
          fill="none"
          strokeWidth={w}
        />
      ))}
      {scale.bridgeGaps && <Bridges points={points} x={x} y={y} w={w} />}
      {scale.dotLabel && selected && (
        <DotMarks points={points} boat={boat} x={x} y={y} />
      )}
      {scale.dots && selected && (
        <Dots points={points} boat={boat} x={x} y={y} scale={scale} />
      )}
      {scale.flags && (
        <Flags points={points} boat={boat} selected={selected} x={x} scale={scale} />
      )}
    </g>
  );
}

// 右端の札の1艇ぶん。最新の走が F・L なら値でなく印を出す（直前の値を最新に読ませない。visual-designer 11/26、
// 選んでいない艇もそろえる。ファン評価 11/26）。右端に値が無く印も無いときは値のある最後の点から点線で引く
function endOf(boat, s) {
  const last = s[s.length - 1];
  const i = s.findLastIndex((p) => p.value !== null && p.value !== undefined);
  if (last.value == null && last.flag)
    return { boat, flag: last.flag, at: s.length - 1, len: s.length };
  return {
    boat,
    v: s[i]?.value,
    at: i,
    len: s.length,
    stale: i < s.length - 1,
  };
}

export function EndLabels({ seriesByBoat, selected, xFor, y, scale, W }) {
  const h = scale.height ?? H;
  const yOf = (e) => (e.flag ? FLAG_Y : y(e.v));
  // 札の縦の位置は推移の図に共通の endLabelLayout（12/1 の共通の凡例）。下へずらすだけだと、
  // 下の方に値が集まった図で札が図の下へはみ出した。下端を越えたら下から押し返す
  const ends = endLabelLayout(
    [...seriesByBoat.entries()]
      .map(([boat, s]) => endOf(boat, s))
      .filter((e) => e.at >= 0)
      .map((e) => ({ ...e, y: yOf(e) })),
    { gap: 16, top: PAD.t, bottom: h - PAD.b },
  );
  const lx = W - PAD.r + 14;
  // 1走目からそろえる図（今節の走）は、全艇の最後の走より手前で終わった艇の引き出し線も点線にする
  // （実線だと先の走まで同じ値が続いて見える。ファン評価 11/26）。日付の横軸の図は、最後の日より前に終わった艇
  const n = Math.max(...[...seriesByBoat.values()].map((s) => s.length));
  const xrOf = (e) => seriesByBoat.get(e.boat)[e.at]?.xr;
  const lastXr = Math.max(...ends.map((e) => xrOf(e) ?? -1));
  const early = (e) =>
    xrOf(e) == null ? scale.alignStart && e.at < n - 1 : xrOf(e) < lastXr;
  return ends.map((e) => {
    const { y: py, yy } = e;
    const px = xFor(seriesByBoat.get(e.boat))(e.at, e.len);
    return (
      <g key={e.boat} className="tl-end">
        {/* 点の中に着順を描く図（dotLabel）は、選んだ艇の右端の点で着順を隠さない */}
        {!e.flag && !(scale.dotLabel && e.boat === selected) && (
          <circle
            cx={px}
            cy={py}
            r={e.boat === selected ? 4.5 : scale.dimOthers ? 2 : 3}
            fill={BOAT_COLORS[e.boat].bg}
            stroke="#9ca3af"
          />
        )}
        <line
          x1={px + 4}
          y1={py}
          x2={lx - 8}
          y2={yy}
          className="trc-leader tl-leader"
          strokeDasharray={e.stale || early(e) ? "2 2" : undefined}
        />
        {/* noBadge の尺度（選手ページ）は艇番の札を描かず、値を札の位置から書く */}
        {!scale.noBadge && <Badge cx={lx} cy={yy} boat={e.boat} />}
        <text
          x={scale.noBadge ? lx - 6 : lx + 10}
          y={yy + 4}
          className={`trc-end tl-end-value${e.flag ? ` trc-end-flag trc-flag-${e.flag}` : ""}`}
          fontWeight={e.boat === selected ? 700 : 400}
        >
          {e.flag ?? fmtValue(e.v, scale.digits, scale)}
        </text>
      </g>
    );
  });
}
