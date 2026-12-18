/**
 * 会場ページの「今節のモーター」の推移の図（BOA-1744、オーナー承認のモック第2版）。
 * 率をタブで選び（既定は2連率）、入れ替え後の月末ごとの通算を線にする。上位5機は茶、下位5機は灰の濃淡、ほかは薄い灰。
 * 上位・下位は率ごとに選び直す（pickHighLow）。凡例（右端の号機・値・使用者と級）・押した時点の値・線の色は
 * 推移の図の共通の src/components/common/TrendLegend.jsx。縦軸は描く点の幅に合わせ、10刻みで外へ丸める（design-system 7番）。
 * 号機を1機選ぶ（表の行・右端の札、オーナー 2026-12-18）と、その線を太く濃く・ほかを薄くし、上に「選んだ号機」の札を出す
 */
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { pickHighLow } from "../../pure/venueMeetMotors.js";
import { TrendSeries, EndLegend, TrendPickFrame } from "../common/TrendLegend.jsx";

const PAD = { l: 30, t: 10, b: 22 };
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

// 上位・下位の機と、その色の段（hi1 が最も高い、lo1 が最も低い）
function tonesOf(motors, key) {
  const { high, low } = pickHighLow(new Map(motors.map((m) => [m.motor, m])), key);
  const tone = new Map([
    ...high.map((m, i) => [m, `hi${Math.min(i, 4) + 1}`]),
    ...low.map((m, i) => [m, `lo${Math.min(i, 4) + 1}`]),
  ]);
  // 押した時点の値の並び: 上位（高い順）、下位（低い順）
  return { tone, high, low, group: (m) => (high.includes(m) ? "high" : "low") };
}

function scaleOf(motors, key, months, width) {
  const vals = motors.flatMap((m) => m.monthly[key]).filter((v) => v != null);
  const lo = Math.floor(Math.min(...vals) / 10) * 10;
  const hi = Math.max(lo + 10, Math.ceil(Math.max(...vals) / 10) * 10);
  const right = width < 600 ? 70 : 190;
  const x = (i) => PAD.l + (i * (width - PAD.l - right)) / Math.max(1, months.length - 1);
  const y = (v) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  return { lo, hi, x, y, right };
}

const segmentsOf = (vals, x, y) =>
  vals.reduce((segs, v, i) => {
    if (v == null) return [...segs, []];
    segs.at(-1).push(`${x(i).toFixed(1)},${y(v).toFixed(1)}`);
    return segs;
  }, [[]]).filter((s) => s.length > 0);

export default function VenueMeetMotorsTrend({ data, picked = null, onPick = () => {} }) {
  const { t } = useTranslation();
  const [key, setKey] = useState("rate2");
  const [ref, width] = useFrameWidth();
  const rowRef = useRef(null);
  const { months, motors } = data;
  const { tone, high, low, group } = tonesOf(motors, key);
  const { lo, hi, x, y, right } = scaleOf(motors, key, months, width);
  const byMotor = new Map(motors.map((m) => [m.motor, m]));
  const colored = [...high, ...low].map((n) => byMotor.get(n));
  const lastOf = (m) => m.monthly[key].findLastIndex((v) => v != null);
  // 選んだ機が上位・下位でない（薄い灰の）ときも、右端に札を足して名前が分かるようにする
  const pickedM = picked == null ? null : byMotor.get(picked);
  const shown = pickedM && !colored.includes(pickedM) ? [...colored, pickedM] : colored;
  const ends = shown.filter((m) => lastOf(m) >= 0).map((m) => ({
    label: String(m.motor), tone: tone.get(m.motor) ?? "muted", group: tone.has(m.motor) ? group(m.motor) : "rest", px: x(lastOf(m)), y: y(m.monthly[key][lastOf(m)]),
    value: `${m[key].toFixed(1)}%`, sub: width < 600 ? null : `${m.racerName ?? ""} ${m.grade ?? ""}`,
    picked: m.motor === picked, dim: picked != null && m.motor !== picked,
  }));
  // 目盛りは10刻み、幅が50を超えたら20刻み（375px で字が詰まった）
  const step = hi - lo > 50 ? 20 : 10;
  const ticks = Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  const rest = motors.length - colored.length;
  const rowOf = (i) => ({
    // 最後の月は前節の最終日までの通算（その月末はまだ来ていないことがある）
    label: t(i === months.length - 1 ? "venueMeetMotors.pickLabelLast" : "venueMeetMotors.pickLabel", { month: Number(months[i].slice(5)), rest }),
    // 機番は「39号機」、率は「36.5%」と単位を付け、番号と率を取り違えない（オーナー 2026-12-16「単位をつけていないのはなぜ？」）
    items: [...high, ...[...low].reverse()].map((n) => byMotor.get(n)).concat(pickedM && !colored.includes(pickedM) ? [pickedM] : []).map((m) => ({ groupStart: m.motor === low.at(-1), label: t("analysis.motor.genTrend.motorNo", { n: m.motor }), tone: tone.get(m.motor) ?? "muted", value: m.monthly[key][i] == null ? "—" : `${m.monthly[key][i].toFixed(1)}%` })),
  });
  return (
    <div className="vmm-trend" data-testid="venue-meet-motors-trend">
      <h3 id="venue-meet-motors-trend">{t("venueMeetMotors.trendTitle")}</h3>
      <div className="tl-tabs" role="tablist">
        {TABS.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={k === key} className={k === key ? "is-on" : ""} onClick={() => setKey(k)}>
            {t(`venueMeetMotors.tab_${k}`)}
          </button>
        ))}
      </div>
      {/* 札の段は常に取る（選んだ・外したで図がずれない）。選ぶ前は案内、選んだら札。外したあとの focus はこの段へ */}
      <p className="vmm-pick-row" ref={rowRef} tabIndex={-1}>
        {pickedM ? (
          <button type="button" className="vmm-picked-chip" data-testid="venue-meet-motors-picked" onClick={() => { onPick(picked); requestAnimationFrame(() => rowRef.current?.focus()); }}>
            {t("venueMeetMotors.pickedLabel", { motor: t("analysis.motor.genTrend.motorNo", { n: picked }) })}
            <span aria-hidden="true"> ✕</span>
            <span className="vmm-sr">{t("venueMeetMotors.pickedClear")}</span>
          </button>
        ) : (
          <span className="vmm-pick-guide" data-testid="venue-meet-motors-pick-guide">{t("venueMeetMotors.pickGuide")}</span>
        )}
      </p>
      <p className="tl-swatches">
        <span className="tl-s-hi3"><i className="tl-swatch" />{t("venueMeetMotors.keyHigh", { n: high.length })}</span>
        <span className="tl-s-lo3"><i className="tl-swatch" />{t("venueMeetMotors.keyLow", { n: low.length })}</span>
        <span className="tl-s-muted"><i className="tl-swatch" />{t("venueMeetMotors.keyRest", { n: rest })}</span>
      </p>
      <div ref={ref}>
        <TrendPickFrame xs={months.map((_, i) => x(i))} width={width} resetKey={key} ariaLabel={t("venueMeetMotors.trendTitle")} rowOf={rowOf}>
          {(pickI) => (
            <svg viewBox={`0 0 ${width} ${H}`} width="100%" role="img" aria-label={t(`venueMeetMotors.tab_${key}`)}>
              {ticks.map((v) => (
                <g key={v}>
                  <line x1={PAD.l} x2={width - right + 4} y1={y(v)} y2={y(v)} className="tl-grid" />
                  <text x={PAD.l - 5} y={y(v) + 4} textAnchor="end" className="tl-tick">{v === hi ? `${v}%` : v}</text>
                </g>
              ))}
              {months.map((mo, i) => (width < 600 && i % 2 ? null : (
                <text key={mo} x={x(i)} y={H - 5} textAnchor="middle" className="tl-tick">{t("venueMeetMotors.month", { month: Number(mo.slice(5)) })}</text>
              )))}
              {/* 描く順: 薄い灰 → 色つき → 選んだ1本（いちばん上） */}
              {[...motors.filter((m) => !tone.has(m.motor)), ...colored].sort((a, b) => (a.motor === picked) - (b.motor === picked)).map((m) => (
                <TrendSeries key={m.motor} tone={tone.get(m.motor) ?? "muted"} segments={segmentsOf(m.monthly[key], x, y)} picked={m.motor === picked} dim={picked != null && m.motor !== picked} />
              ))}
              {pickI != null && <line x1={x(pickI)} x2={x(pickI)} y1={PAD.t} y2={H - PAD.b} className="tl-pick-line" />}
              {/* 右端の色つきの数字は号機（率には % が付く）。列の頭に「号機」と書く */}
              <text x={width - right + 9} y={7} className="tl-end-cap">{t("venueMeetMotors.endCap")}</text>
              <EndLegend items={ends} x0={width - right + 16} top={PAD.t} bottom={H - PAD.b} groupGap={8} onPick={(n) => onPick(Number(n))} />
            </svg>
          )}
        </TrendPickFrame>
      </div>
    </div>
  );
}
