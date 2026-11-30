/**
 * イン崩れ注意度の実績の区分の行（/accuracy、オーナー 2026-11-30 承認の v12）。どの区分も1号艇の1着率とイン飛び（3着外）を
 * 同じ並びで出し、着順の内訳（1着・2着・3着・イン飛び）の太い棒と、全レース（会場を選んだらその会場の全レース）の同じ内訳の
 * 細い棒を並べる。差は区分の値の側に「全レースより ±pt」。30レース未満は件数だけ。2着・3着の無い古い集計は1着率の文だけ。
 * 値の計算は src/pure/inCautionMetrics.js。部品の置き場と色は InCautionLevelRow.css
 */
import {
  metricRate,
  placeBreakdown,
  PLACES,
} from "../../pure/inCautionMetrics.js";
import { MIN_RATE_N, pct1 } from "../../utils/inCautionAccuracy";
import "./InCautionLevelRow.css";

/** 全レースとの差（ポイント、符号つき小数1桁。plan.md §14 の符号つきの差） */
const diffPt = (rate, base) => {
  const d = Math.round((rate - base) * 1000) / 10;
  return `${d > 0 ? "+" : d < 0 ? "−" : "±"}${Math.abs(d).toFixed(1)}`;
};

/** 着順の内訳の積み上げ棒。中の数字は2着・3着だけ（1着とイン飛びは棒の両端の上に出す） */
function StackBar({ parts, base = false, t }) {
  return (
    <div
      className={`icl-stack${base ? " icl-stack--base" : ""}`}
      role="img"
      aria-label={PLACES.map(
        (pl, i) => `${t(`accuracy.inCaution.place.${pl}`)} ${pct1(parts[i])}%`,
      ).join(t("listSeparator"))}
    >
      {PLACES.map((pl, i) => (
        <span
          key={pl}
          className={`icl-seg icl-seg--${pl}`}
          style={{ width: `${parts[i] * 100}%` }}
        >
          {!base && (pl === "second" || pl === "third") && parts[i] >= 0.08
            ? `${Math.round(parts[i] * 100)}%`
            : ""}
        </span>
      ))}
    </div>
  );
}

/** 1つの値（1着率かイン飛び）と、全レースとの差 */
function End({ metric, v, bv, t }) {
  return (
    <span className={`icl-end icl-end--${metric}`}>
      <span>
        {t(`accuracy.inCaution.metric.${metric}`)}
        <strong className="icl-rate">{v === null ? "—" : `${pct1(v)}%`}</strong>
      </span>
      {v !== null && bv !== null && (
        <span className="icl-diff">
          {t("accuracy.inCaution.diff", { d: diffPt(v, bv) })}
        </span>
      )}
    </span>
  );
}

/** 凡例（1着・2着・3着・イン飛び） */
export function PlaceLegend({ t }) {
  return (
    <ul className="icl-legend" aria-hidden="true">
      {PLACES.map((pl) => (
        <li key={pl}>
          <span className={`icl-swatch icl-seg--${pl}`} />
          {t(`accuracy.inCaution.placeLegend.${pl}`)}
        </li>
      ))}
    </ul>
  );
}

/**
 * @param {{row: {level: string, n: number, rate: number|null, share: number|null}, sums: object, baseSums: object, t: Function}} props
 *   row は inCautionAccuracyView の行、sums・baseSums は集計の {n, nonWin, second?, third?, out3?}
 */
export default function InCautionLevelRow({ row, sums, baseSums, t }) {
  const parts = row.rate === null ? null : placeBreakdown(sums, MIN_RATE_N);
  const baseParts = placeBreakdown(baseSums, MIN_RATE_N);
  const rate = (m) => metricRate(sums, m, MIN_RATE_N);
  const baseRate = (m) => metricRate(baseSums, m, MIN_RATE_N);
  const metrics = rate("out3") === null ? ["win"] : ["win", "out3"];
  return (
    <li className={`ica-row ica-row--${row.level}`}>
      <div className="icl-head">
        <span className="ica-row-label">{t(`inCaution.level.${row.level}`)}</span>
        <span className="icl-count">
          {row.rate === null
            ? t("accuracy.inCaution.countFew", { n: row.n.toLocaleString() })
            : t("accuracy.inCaution.countShare", {
                n: row.n.toLocaleString(),
                share: Math.round(row.share * 100),
              })}
        </span>
      </div>
      {row.rate !== null && (
        <div className="icl-ends">
          {metrics.map((m) => (
            <End key={m} metric={m} v={rate(m)} bv={baseRate(m)} t={t} />
          ))}
        </div>
      )}
      {parts && <StackBar parts={parts} t={t} />}
      {parts && baseParts && <StackBar parts={baseParts} base t={t} />}
      {/* 比べる相手の値は、内訳の無い古い集計でも出す（差だけにしない。ファン評価 2026-11-30 P2） */}
      {row.rate !== null && baseRate("win") !== null && (
        <div className="icl-ends icl-ends--base">
          {metrics.map((m) => (
            <span key={m}>
              {t("accuracy.inCaution.baseEnd", {
                m: t(`accuracy.inCaution.metric.${m}`),
                p: pct1(baseRate(m)),
              })}
            </span>
          ))}
        </div>
      )}
    </li>
  );
}
