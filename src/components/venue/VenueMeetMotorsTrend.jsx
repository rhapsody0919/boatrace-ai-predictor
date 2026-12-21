/**
 * 会場ページの「今節のモーター」の推移の図（BOA-1744、オーナー決定 2026-12-18「案E」）。
 * 率をタブで選び（既定は2連率）、入れ替え後の「各節の終わりまでの通算」を点にする。描くのは3つだけ:
 * 選んだ号機の太線、全機の平均の点線、全機の真ん中半分の灰の帯。右端の札も選んだ号機と「平均」だけ。
 * 何も選んでいないときは表の1行目の号機（shown）を描く。横軸は点のある最初の節から、縦軸は帯・平均・線の最小・最大に
 * 5pt の余白を足して10刻みで外へ丸める（0 から始めない）。押した時点の値・線の色は推移の図の共通の src/components/common/TrendLegend.jsx
 */
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MEET_MOTOR_MIN_RUNS, axisRangeOf, firstPointIndex, spreadOf, tableRows } from "../../pure/venueMeetMotors.js";
import { TrendSeries, TrendPickFrame } from "../common/TrendLegend.jsx";
import TermHintButton from "../race/TermHintButton.jsx";

// 縦軸の頭の「100%」が切れないよう左の余白は36（30では「00%」になった）
// 上の余白は16（右端の列の頭「号機」が上で切れた）
const PAD = { l: 36, t: 16, b: 22 };
// タブの並びは狭い順（1着率・2連率・3連率。オーナー 2026-12-16「2連率や3連率、1着率の順番が気になる」）。既定は今までどおり2連率
const TABS = ["rate1", "rate2", "rate3"];
const H = 280;

function useFrameWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(340);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = (px) => setW(Math.max(280, Math.floor(px)));
    fit(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([e]) => fit(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

// 描く値（各機の点・帯・平均）の幅に合わせ、5pt の余白を足して10刻みで外へ丸める。0 から始めない（0〜100 の外へは出さない）
function scaleOf(vals, spreads, count, width) {
  const all = [...vals.filter((v) => v != null), ...spreads.flatMap((p) => (p ? [p.lo, p.hi, p.avg] : []))];
  const r = axisRangeOf(all);
  const lo = Math.max(0, r.lo);
  const hi = Math.min(100, Math.max(r.hi, lo + 10));
  const right = width < 600 ? 84 : 110;
  // 点のある節が1つだけのときは右端（右の札のそば）に置く
  const x = (i) => (count <= 1 ? width - right : PAD.l + (i * (width - PAD.l - right)) / (count - 1));
  const y = (v) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  return { lo, hi, x, y, right };
}

// 値の無い所で切った線（2点以上）と、前後に点が無い1点（点だけ描く）
function shapesOf(vals, x, y) {
  const runs = vals.reduce((acc, v, i) => (v == null ? [...acc, []] : (acc.at(-1).push([x(i), y(v)]), acc)), [[]]).filter((r) => r.length > 0);
  const text = (r) => r.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`);
  return { segments: runs.filter((r) => r.length > 1).map(text), dots: runs.filter((r) => r.length === 1).map((r) => r[0]) };
}

// 帯（真ん中半分）の多角形。帯のある節が2つ以上続く所だけ描く
function bandPaths(spreads, x, y) {
  const runs = spreads.reduce((acc, p, i) => (p == null ? [...acc, []] : (acc.at(-1).push([i, p]), acc)), [[]]).filter((r) => r.length > 1);
  return runs.map((r) => ({
    area: [...r.map(([i, p]) => `${x(i).toFixed(1)},${y(p.hi).toFixed(1)}`), ...[...r].reverse().map(([i, p]) => `${x(i).toFixed(1)},${y(p.lo).toFixed(1)}`)].join(" "),
    avg: r.map(([i, p]) => `${x(i).toFixed(1)},${y(p.avg).toFixed(1)}`).join(" "),
  }));
}

const dateOf = (ymd) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;

// 札の段は常に取る（選んだ・外したで図がずれない）。選ぶ前は表の1行目の号機の札（✕なし）、選んだら✕つきの札。外したあとの focus はこの段へ
function PickChip({ picked, shown, onPick, rowRef }) {
  const { t } = useTranslation();
  const motorNo = (n) => t("analysis.motor.genTrend.motorNo", { n });
  return (
    <p className="vmm-pick-row" ref={rowRef} tabIndex={-1}>
      {picked != null ? (
        <button type="button" className="vmm-picked-chip" data-testid="venue-meet-motors-picked" onClick={() => { onPick(picked); requestAnimationFrame(() => rowRef.current?.focus()); }}>
          {t("venueMeetMotors.pickedLabel", { motor: motorNo(picked) })}
          <span aria-hidden="true"> ✕</span>
          <span className="vmm-sr">{t("venueMeetMotors.pickedClear")}</span>
        </button>
      ) : (
        <span className="vmm-picked-chip is-default" data-testid="venue-meet-motors-shown">{t("venueMeetMotors.pickedLabel", { motor: motorNo(shown) })}</span>
      )}
    </p>
  );
}

// 図の本体（SVG）。軸・帯と平均・選んだ号機の線・右端の札
function TrendSvg({ pickI, chart }) {
  const { t } = useTranslation();
  const { width, ticks, right, meets, labelStride, spreads, vals, avgs, ends, lastA, x, y, key } = chart;
  const bands = bandPaths(spreads, x, y);
  const hi = ticks.length - 1;
  return (
    <svg viewBox={`0 0 ${width} ${H}`} width="100%" role="img" aria-label={t(`venueMeetMotors.tab_${key}`)}>
      {ticks.map((v, ti) => (
        <g key={v}>
          <line x1={PAD.l} x2={width - right + 4} y1={y(v)} y2={y(v)} className="tl-grid" />
          <text x={PAD.l - 5} y={y(v) + 4} textAnchor="end" className="tl-tick">{ti === hi ? `${v}%` : v}</text>
        </g>
      ))}
      {meets.map((end, i) => (i % labelStride ? null : (
        <text key={end} x={x(i)} y={H - 5} textAnchor="middle" className="tl-tick">{dateOf(end)}</text>
      )))}
      {/* 帯（全機の真ん中半分）と全機の平均の点線は線の後ろ。意味は「?」の中 */}
      {bands.map((b) => (
        <g key={b.area} className="vmm-spread" aria-hidden="true">
          <polygon className="vmm-band" points={b.area} />
          <polyline className="vmm-avg" points={b.avg} />
        </g>
      ))}
      {/* 平均の点線は2節以上続く所だけ。1点のときは平均にも点を1つ（札だけが浮かない） */}
      {lastA >= 0 && bands.length === 0 && <circle className="vmm-avg-dot" cx={x(lastA)} cy={y(avgs[lastA])} r="3" />}
      <TrendSeries tone="muted" picked {...shapesOf(vals, x, y)} dots={vals.flatMap((v, i) => (v == null ? [] : [[x(i), y(v)]]))} />
      {pickI != null && <line x1={x(pickI)} x2={x(pickI)} y1={PAD.t} y2={H - PAD.b} className="tl-pick-line" />}
      {ends.map((e) => (
        <g key={e.label} className={`vmm-end${e.picked ? " is-picked" : ""}`}>
          <text x={width - right + 8} y={e.yy + 4} className="tl-end-mark">{e.label}</text>
          <text x={width - right + 8 + (e.picked ? 24 : 30)} y={e.yy + 4} className="tl-end-value">{e.value}</text>
        </g>
      ))}
    </svg>
  );
}

export default function VenueMeetMotorsTrend({ data, picked = null, onPick = () => {} }) {
  const { t } = useTranslation();
  const [key, setKey] = useState("rate2");
  const [ref, width] = useFrameWidth();
  const rowRef = useRef(null);
  const { motors } = data;
  // 描く号機: 選んだ機、無ければ表の1行目（既定の表の先頭）
  const shown = picked ?? tableRows(new Map(motors.map((m) => [m.motor, m])))[0]?.motor;
  const motorNo = (n) => t("analysis.motor.genTrend.motorNo", { n });
  // 横軸は点のある最初の節から（空白の左半分を作らない）。どの機にも点が無ければ図は出さず、理由を書く
  const from = firstPointIndex(motors.map((m) => m.perMeet[key]));
  if (from < 0) return (
    <div className="vmm-trend" data-testid="venue-meet-motors-trend">
      <h3 id="venue-meet-motors-trend">{t("venueMeetMotors.trendTitleMeet")}</h3>
      <p className="vmm-no-points" data-testid="venue-meet-motors-no-points">{t("venueMeetMotors.noPoints", { n: MEET_MOTOR_MIN_RUNS })}</p>
    </div>
  );
  const meets = data.meetEnds.slice(from);
  const spreads = meets.map((_, i) => spreadOf(motors.map((m) => m.perMeet[key][from + i])));
  const vals = (motors.find((m) => m.motor === shown)?.perMeet[key] ?? []).slice(from);
  const { lo, hi, x, y, right } = scaleOf(vals, spreads, meets.length, width);
  const lastOf = (list) => list.findLastIndex((v) => v != null);
  const avgs = spreads.map((p) => p?.avg ?? null);
  const lastV = lastOf(vals);
  const lastA = lastOf(avgs);
  const fmt = (v) => `${v.toFixed(1)}%`;
  // 右端の札は選んだ号機と「平均」の2つ。上から順に、字の高さ15以上あける
  const ends = [
    lastV >= 0 && { label: String(shown), px: x(lastV), y: y(vals[lastV]), value: fmt(vals[lastV]), picked: true },
    lastA >= 0 && { label: t("venueMeetMotors.avgLabel"), px: x(lastA), y: y(avgs[lastA]), value: fmt(avgs[lastA]) },
  ].filter(Boolean).sort((a, b) => a.y - b.y).reduce((acc, e) => [...acc, { ...e, yy: acc.length && e.y < acc.at(-1).yy + 15 ? acc.at(-1).yy + 15 : e.y }], []);
  // 目盛りは10刻み、幅が50を超えたら20刻み（375px で字が詰まった）。刻みの倍数に置く
  const step = hi - lo > 50 ? 20 : 10;
  const ticks = Array.from({ length: Math.floor(hi / step) - Math.ceil(lo / step) + 1 }, (_, i) => (Math.ceil(lo / step) + i) * step);
  // 節の最終日の字は、図の幅に入る数だけ（狭い幅は4つほど、広い幅は8つほど）
  const labelStride = Math.max(1, Math.ceil(meets.length / (width < 600 ? 4 : 8)));
  const rowOf = (i) => ({
    label: t("venueMeetMotors.pickLabelMeet", { date: dateOf(meets[i]) }),
    items: [
      { label: motorNo(shown), tone: "muted", value: vals[i] == null ? "—" : fmt(vals[i]) },
      { label: t("venueMeetMotors.avgLabel"), tone: "muted", value: avgs[i] == null ? "—" : fmt(avgs[i]) },
    ],
  });
  return (
    <div className="vmm-trend" data-testid="venue-meet-motors-trend">
      <h3 id="venue-meet-motors-trend">{t("venueMeetMotors.trendTitleMeet")}</h3>
      <div className="tl-tabs" role="tablist">
        {TABS.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={k === key} className={k === key ? "is-on" : ""} onClick={() => setKey(k)}>
            {t(`venueMeetMotors.tab_${k}`)}
          </button>
        ))}
      </div>
      {/* 札の段は常に取る（選んだ・外したで図がずれない）。選ぶ前は表の1行目の号機の札（✕なし）、選んだら✕つきの札。外したあとの focus はこの段へ */}
      <PickChip picked={picked} shown={shown} onPick={onPick} rowRef={rowRef} />
      <p className="vmm-caption">
        {t("venueMeetMotors.trendCaption")}
        <TermHintButton termKey="venueMeetMotorsTrend" explanation={t("venueMeetMotors.trendHint", { n: MEET_MOTOR_MIN_RUNS })} />
      </p>
      <div ref={ref}>
        <TrendPickFrame xs={meets.map((_, i) => x(i))} width={width} resetKey={`${key}-${shown}`} ariaLabel={t("venueMeetMotors.trendTitleMeet")} rowOf={rowOf}>
          {(pickI) => (
            <TrendSvg pickI={pickI} chart={{ width, ticks, right, meets, labelStride, spreads, vals, avgs, ends, lastA, x, y, key }} />
          )}
        </TrendPickFrame>
      </div>
    </div>
  );
}
