/**
 * VenueDayStrip - 「この日の水面傾向」の 1R〜12R の帯（会場の特徴のレーン、オーナー承認 2026-12-05、モック venue-today-wx の (2)）。
 *
 * 行は「風」「波」「1着」の3つ。値は src/pure/venueDayStrip.js（風の向きの種類と風速・10cm で頭打ちの波の棒・1着の艇番）。
 * 直前情報や結果の無いレースは「·」。今のレース（最後に観測したレース）の列は地を薄く。帯の下に凡例を1行。
 * 並びは行ごとの flex（レース数で列が変わるので、固定列のグリッドにしない。verify-code-pitfalls）
 */
import { useTranslation } from "react-i18next";
import BoatBadge from "../race/BoatBadge";
import "./VenueDayStrip.css";

// 矢印（追い風は右、向かい風は左、横風は上、無風は点）。色は文字の色。「今」の段（VenueDayWaterCard）も使う
const ARROW = { tail: "M2 6h13m0 0l-4-4m4 4l-4 4", head: "M16 6H3m0 0l4-4m-4 4l4 4", cross: "M9 11V1m0 0L5 5m4-4l4 4" };
export function WindMark({ kind, size = 18 }) {
  if (kind === "calm") return <span className="vdw-calm" aria-hidden="true">●</span>;
  if (!ARROW[kind]) return null;
  return (
    <svg width={size} height={(size * 2) / 3} viewBox="0 0 18 12" aria-hidden="true">
      <path d={ARROW[kind]} stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

const Dot = () => <span className="vdw-dot">·</span>;

function Row({ label, strip, current, render, testId }) {
  return (
    <div className="vdw-strip__row" data-testid={testId}>
      <span className="vdw-strip__label">{label}</span>
      {strip.map((c) => (
        <span key={c.raceNumber} className={`vdw-strip__cell${c.raceNumber === current ? " is-current" : ""}`}>
          {render(c) ?? <Dot />}
        </span>
      ))}
    </div>
  );
}

export default function VenueDayStrip({ strip, current }) {
  const { t } = useTranslation();
  if (strip.length === 0) return null;
  return (
    <div className="vdw-strip" data-testid="venue-day-water-strip">
      <Row label="" strip={strip} current={current} render={(c) => <span className="vdw-sub">{c.raceNumber}R</span>} />
      <Row
        label={t("venueDayWater.rowWind")}
        strip={strip}
        current={current}
        testId="venue-day-water-strip-wind"
        render={(c) =>
          c.wind && (
            <span className="vdw-wind">
              <WindMark kind={c.wind.kind} />
              <b>{c.wind.speed ?? ""}</b>
            </span>
          )
        }
      />
      <Row
        label={t("venueDayWater.rowWave")}
        strip={strip}
        current={current}
        testId="venue-day-water-strip-wave"
        render={(c) =>
          c.wave && (
            <span className="vdw-wave">
              <i style={{ height: `${Math.max(2, c.wave.barHeight * 20)}px` }} />
              <b>{c.wave.cm}</b>
            </span>
          )
        }
      />
      <Row
        label={t("venueDayWater.rowWinner")}
        strip={strip}
        current={current}
        testId="venue-day-water-strip-winner"
        render={(c) => c.winner && <BoatBadge n={c.winner} size="xs" />}
      />
      <p className="vdw-sub vdw-legend">{t("venueDayWater.legend")}</p>
    </div>
  );
}
