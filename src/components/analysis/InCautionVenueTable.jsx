/**
 * イン崩れ注意度の実績の24会場の一覧（オーナー 2026-11-30 承認の v12）。会場コード順で固定し、並べ替えも色付けもしない。
 * 値は1着率とイン飛びを切り替える（375px で8列にしない）。30レース未満は件数だけ。全レースの列を先頭に線で分けて
 * 行ごとに横に読ませ、「?」に会場どうしを比べない旨を書く（data-scientist 2026-11-30）。CSS は InCautionAccuracyChart.css
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { hasOut3, METRICS, metricRate } from "../../pure/inCautionMetrics.js";
import { MIN_RATE_N, pct1 } from "../../utils/inCautionAccuracy";
import TermHintButton from "../race/TermHintButton";

const LEVELS = ["high", "mid", "low"];

function Cell({ sums, metric, base = false }) {
  const rate = metricRate(sums, metric, MIN_RATE_N);
  return (
    <td className={base ? "icv-base" : undefined}>
      {rate !== null && <span className="icv-rate">{pct1(rate)}%</span>}
      <span className="icv-n">{(sums?.n ?? 0).toLocaleString()}</span>
    </td>
  );
}

function Row({ code, name, section, metric, chosen, onPick }) {
  return (
    <tr className={chosen ? "icv-row--on" : undefined}>
      <th scope="row">
        <button type="button" className="icv-venue" aria-pressed={chosen} onClick={() => onPick(code)}>
          {name}
        </button>
      </th>
      <Cell sums={section.base} metric={metric} base />
      {LEVELS.map((lv) => (
        <Cell key={lv} sums={section.byLevel?.[lv]} metric={metric} />
      ))}
    </tr>
  );
}

/** national は公開後か公開前の検証の集計（byVenue を持つ）。venue は選んだ会場コード（全国は ""） */
export default function InCautionVenueTable({ national, period, tabLabel, venue, onPick, onShowPre }) {
  const { t } = useTranslation();
  const [chosenMetric, setMetric] = useState("win");
  const byVenue = national.byVenue ?? {};
  const codes = Object.keys(byVenue).sort();
  const metrics = hasOut3(national) ? METRICS : ["win"];
  const metric = metrics.includes(chosenMetric) ? chosenMetric : "win";
  if (codes.length === 0) return null;
  const metricName = t(`accuracy.inCaution.metric.${metric}`);
  const title = t("accuracy.inCaution.venueTableTitle", { tab: tabLabel, metric: metricName });
  // どの会場も崩れやすい・堅めが30レースに届かない間は、件数だけの24行を出さず1行にする（ファン評価 11/30）
  const anyRate = codes.some((c) =>
    ["high", "low"].some((lv) => metricRate(byVenue[c].byLevel?.[lv], "win", MIN_RATE_N) !== null),
  );
  const few = (
    <p className="ica-note">
      {t("accuracy.inCaution.venueTableFew")}
      {onShowPre && (
        <button type="button" className="icv-to-pre" onClick={onShowPre}>
          {t("accuracy.inCaution.venueTableToPre")}
        </button>
      )}
    </p>
  );
  return (
    <div className="ica-card icv" id="ica-venue-table">
      <div className="ica-card-head">
        <h3 className="ica-card-title">{title}</h3>
        {anyRate && <TermHintButton termKey="inCautionVenueTable" period={period} />}
      </div>
      {!anyRate && few}
      {anyRate && metrics.length > 1 && (
        <div className="ica-switch" role="group">
          {metrics.map((m) => (
            <button key={m} type="button" className="ica-switch-btn" aria-pressed={m === metric} onClick={() => setMetric(m)}>
              {t(`accuracy.inCaution.metric.${m}`)}
            </button>
          ))}
        </div>
      )}
      {anyRate && (
      <table className="icv-table">
        <thead>
          <tr>
            {/* 送っても今の値が分かるよう、固定する見出しの左上に値の名前（ファン評価 11/30） */}
            <th scope="col">
              {t("accuracy.inCaution.venueLabel")}
              <span className="icv-metric-now">{metricName}</span>
            </th>
            <th scope="col" className="icv-base">
              {t("accuracy.inCaution.allBase")}
            </th>
            {LEVELS.map((lv) => (
              <th scope="col" key={lv} className={`icv-h--${lv}`}>
                {t(`inCaution.level.${lv}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <Row
            code=""
            name={t("accuracy.inCaution.venueNational")}
            section={national}
            metric={metric}
            chosen={!venue}
            onPick={onPick}
          />
          {codes.map((code) => (
            <Row
              key={code}
              code={code}
              name={t(`venues.${Number(code)}`)}
              section={byVenue[code]}
              metric={metric}
              chosen={code === venue}
              onPick={onPick}
            />
          ))}
        </tbody>
      </table>
      )}
    </div>
  );
}
