/**
 * 1人の選手の直近の期を、期を列にして並べる表（R-10「期別成績の箱を期の段に」）。
 * 今までの箱は前期1つだけで、期をまたいだ動きが見えなかった。値は公式の期別成績（racer_period_stats）で、
 * 取得は箱と同じ（getRacerPeriodStats、6人分を1クエリ。取得を足さない）。
 * 値だけを並べ、上がった・下がったの判定や色は付けない（plan.md §14）。データは props で受け取る（§13）
 */
import { useTranslation } from "react-i18next";
import { stepLabelParts } from "../../../pure/racerWinRateSteps.js";
import "./PeriodColumnsTable.css";

const fmt = {
  winRate: (v) => v.toFixed(2),
  top2Rate: (v) => `${v.toFixed(1)}%`,
  avgSt: (v) => v.toFixed(2).replace(/^0/, ""),
  finals: (v) => String(v),
  wins: (v) => String(v),
  starts: (v) => String(v),
};
const ROWS = ["winRate", "top2Rate", "avgSt", "finals", "wins", "starts"];

export default function PeriodColumnsTable({ columns }) {
  const { t } = useTranslation();
  if (!Array.isArray(columns) || !columns.some((c) => c.starts !== null))
    return null;
  return (
    <div className="pct">
      <p className="pct-title">
        {t("basicInfo.periodColumns.title", { n: columns.length })}
      </p>
      <div className="pct-scroll">
        <table className="pct-table">
          <thead>
            <tr>
              <th scope="col" />
              {columns.map((c) => {
                const { from, to, month } = stepLabelParts(c);
                return (
                  <th key={c.calcFrom} scope="col" className="pct-period">
                    <span>{t("basicInfo.trend.stepFrom", { from })}</span>
                    <span>
                      {month === null
                        ? to
                        : t("basicInfo.trend.stepMonth", { month })}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((k) => (
              <tr key={k}>
                <th scope="row">{t(`basicInfo.periodColumns.rows.${k}`)}</th>
                {columns.map((c) => (
                  <td key={c.calcFrom}>{c[k] === null ? "—" : fmt[k](c[k])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
