/**
 * RacerFormDeltaBars - 選手調子の6艇の「全国勝率の約90日前との差」を、0 を中央にした左右の棒で並べる（T-20 案A、オーナー 2026-12-07）。
 * plan.md §14: 差は符号つきの数字で、↑↓・上下の色・最良の金枠は付けない（勝率の変化の金は効き目を確かめて退けた。
 * docs/design/gold-best-of-six/result.md）。今の全国勝率と約90日前の値は数字で添える。
 * 行は押すと節ごとの推移へ入る（.motor-ranking-row は今までの表の行と同じ印）
 */
import BoatBadge from "../race/BoatBadge";
import TermHintButton from "../race/TermHintButton";
import { formatSigned } from "../../pure/dataFormat.js";
import "./RacerFormDeltaBars.css";

// 物差しの半分の幅（勝率の差）。6艇の差がこれより小さくても、小さな差を大きく見せない下限（visual-designer 12/7）
const MIN_HALF_SCALE = 0.5;
// 棒の最大の長さ（中央から片側の %）。棒の先に差の数字（−0.64 など）が入る分を残す（375px で名前の欄に食い込まない）
const MAX_BAR_PERCENT = 24;

/** 棒の幅（中央から片側の % ）。差が無い・値が無いときは 0 */
function barWidthPercent(delta, halfScale) {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) return 0;
  return (Math.min(Math.abs(delta), halfScale) / halfScale) * MAX_BAR_PERCENT;
}

function DeltaRow({ t, row, halfScale, setDrillDownRacer }) {
  const delta = row.delta;
  const width = barWidthPercent(delta, halfScale);
  const clickable = row.racer_id !== null;
  return (
    <button
      type="button"
      className={`motor-ranking-row rfd-row${clickable ? "" : " non-clickable-row"}`}
      onClick={() => clickable && setDrillDownRacer(row.racer_id)}
      disabled={!clickable}
    >
      <span className="rfd-who">
        <span className="rfd-name-line">
          <BoatBadge n={row.boat_number} size="sm" />
          <span className="rfd-name" translate="no">
            {row.player_name?.replace(/\s+/g, "")}
          </span>
        </span>
        <span className="rfd-past">
          {row.past_win_rate !== null
            ? t("analysis.racerForm.pastShort", { rate: row.past_win_rate.toFixed(2) })
            : t("analysis.noData")}
        </span>
      </span>
      <span className="rfd-track" aria-hidden={delta === null}>
        <span className="rfd-axis" />
        {delta !== null && (
          <>
            <span
              className={`rfd-bar ${delta >= 0 ? "rfd-bar--up" : "rfd-bar--down"}`}
              style={{ width: `${width}%` }}
            />
            <span
              className={`rfd-delta ${delta >= 0 ? "rfd-delta--up" : "rfd-delta--down"}`}
              style={delta >= 0 ? { left: `calc(50% + ${width}% + 4px)` } : { right: `calc(50% + ${width}% + 4px)` }}
            >
              {formatSigned(delta, 2)}
            </span>
          </>
        )}
      </span>
      <span className="rfd-current">{row.win_rate?.toFixed(2) ?? "—"}</span>
    </button>
  );
}

export default function RacerFormDeltaBars({ t, breakdown, setDrillDownRacer }) {
  const deltas = breakdown.map((r) => r.delta).filter((d) => d !== null && Number.isFinite(d));
  const halfScale = Math.max(MIN_HALF_SCALE, ...deltas.map((d) => Math.abs(d)));
  return (
    <div className="rfd">
      <p className="rfd-title">
        {t("analysis.racerForm.barsTitle")}
        <TermHintButton termKey="racerFormBars" />
      </p>
      <div className="rfd-head" aria-hidden="true">
        <span />
        <span className="rfd-head-axis">{t("analysis.racerForm.axisLabel")}</span>
        <span className="rfd-head-current">{t("analysis.racerForm.currentShort")}</span>
      </div>
      <div className="rfd-rows">
        {breakdown.map((row) => (
          <DeltaRow
            key={row.boat_number}
            t={t}
            row={row}
            halfScale={halfScale}
            setDrillDownRacer={setDrillDownRacer}
          />
        ))}
      </div>
      <div className="rfd-scale" aria-hidden="true">
        <span />
        {/* 目盛りは棒の端（中央 ± MAX_BAR_PERCENT）に置く */}
        <span className="rfd-scale-marks">
          <span style={{ left: `${50 - MAX_BAR_PERCENT}%` }}>{formatSigned(-halfScale, 2)}</span>
          <span style={{ left: "50%" }}>{formatSigned(0, 2)}</span>
          <span style={{ left: `${50 + MAX_BAR_PERCENT}%` }}>{formatSigned(halfScale, 2)}</span>
        </span>
        <span />
      </div>
    </div>
  );
}
