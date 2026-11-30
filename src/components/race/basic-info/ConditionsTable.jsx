import { useTranslation } from "react-i18next";
import {
  SMALL_SAMPLE_THRESHOLD,
  WAVE_EXCLUDED_VENUE_CODES,
} from "../../../pure/basicInfoStats.js";
import { formatMetricValue } from "./format";
import TermHintButton from "../TermHintButton";

// 母数が他の行と違う行（初日・最終日・波・F持ち・Fなし）のまとまりの上の区切り。
// 母数は文でなく各行の「34走（187走中）」に出し、判定できた走だけを数える理由と
// 江戸川を除いた走数は「?」の中へ（plan.md §14、オーナー 2026-11-30、G1 束6 ⑦）
function BaseGroupRow({ condRows }) {
  const { t } = useTranslation();
  const wave = condRows.find((r) => r.key === "wave5");
  const hint =
    wave?.excludedN > 0 ? (
      <TermHintButton
        termKey="basicInfoConditionsBaseWave"
        values={{
          venue: [...WAVE_EXCLUDED_VENUE_CODES]
            .map((code) => t(`venues.${code}`))
            .join(t("basicInfo.conditionsBaseNoteSeparator")),
          n: wave.excludedN,
        }}
      />
    ) : (
      <TermHintButton termKey="basicInfoConditionsBase" />
    );
  return (
    <tr className="rbit-conditions-group">
      <td colSpan={3}>
        <span className="rbit-conditions-group-label">
          {t("basicInfo.conditionsBaseGroup")}
          {hint}
        </span>
      </td>
    </tr>
  );
}

function runCount(t, row) {
  return row.baseN === null
    ? t("basicInfo.conditionsRunCount", { n: row.n })
    : t("basicInfo.conditionsRunCountOf", { n: row.n, base: row.baseN });
}

export default function ConditionsTable({ condRows, metric }) {
  const { t } = useTranslation();
  const firstBaseKey = condRows.find((r) => r.baseN !== null)?.key;
  return (
    <table className="rbit-conditions-table">
      {/* 列の幅を固定し、行名の「?」で値の列が動かないようにする（visual-designer、G1 束6 ⑦） */}
      <colgroup>
        <col className="rbit-conditions-col-label" />
        <col className="rbit-conditions-col-value" />
        <col className="rbit-conditions-col-n" />
      </colgroup>
      <tbody>
        {condRows.flatMap((row) => {
          const small = row.n > 0 && row.n < SMALL_SAMPLE_THRESHOLD;
          const line = (
            <tr key={row.key}>
              <th scope="row">
                {t(`basicInfo.conditions.${row.key}`)}
                {/* 最終日は優勝戦を含み1号艇が勝ち上がった選手になる（構造の差）。理由は「?」へ */}
                {row.key === "finalDay" && (
                  <TermHintButton termKey="basicInfoConditionsFinalDay" />
                )}
              </th>
              <td
                className={`rbit-conditions-value${small ? " is-small-sample" : ""}`}
              >
                {row.value === null ? "—" : formatMetricValue(metric, row.value)}
              </td>
              <td
                className={`rbit-conditions-n${small ? " is-small-sample" : ""}`}
              >
                {small && (
                  <span
                    className="rbit-conditions-warn"
                    title={t("basicInfo.smallSampleTitle")}
                  >
                    ⚠
                  </span>
                )}
                {runCount(t, row)}
              </td>
            </tr>
          );
          return row.key === firstBaseKey
            ? [<BaseGroupRow key="base-group" condRows={condRows} />, line]
            : [line];
        })}
      </tbody>
    </table>
  );
}
