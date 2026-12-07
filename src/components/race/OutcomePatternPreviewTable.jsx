import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { trackEvent } from "../../utils/analytics";
import { patternRate } from "../../pure/outcomePreview.js";

function OutcomePatternPreviewTable({
  topPatterns,
  firstBoat,
  boatTotalRaces,
  venueTotalRaces,
  venueCode,
  venueName,
}) {
  const { t } = useTranslation();
  // 分母を数で見せる。分析ツールの出目分布（会場の全レースが分母）と値が違うため（オーナー 2026-11-25、#3468 の対）
  const wins = boatTotalRaces ? boatTotalRaces.toLocaleString() : null;
  return (
    <div className="table-wrapper">
      {wins && (
        <p className="outcome-preview-wins">
          {t("outcomePreview.wins", {
            venue: venueName,
            boat: firstBoat,
            wins,
          })}
        </p>
      )}
      <table className="pattern-table">
        <thead>
          <tr>
            <th>{t("outcomePreview.rank")}</th>
            <th>{t("betting.trifecta")}</th>
            <th>{t("outcomePreview.count")}</th>
            <th>{t("outcomePreview.rate")}</th>
            <th>{t("outcomePreview.avgPayout")}</th>
          </tr>
        </thead>
        <tbody>
          {topPatterns.map((pattern, idx) => (
            <tr key={idx}>
              <td className="rank">{idx + 1}</td>
              <td className="trifecta">
                {firstBoat}-{pattern.second_boat}-{pattern.third_boat}
              </td>
              <td className="count">{pattern.count}</td>
              <td className="probability">
                {patternRate(pattern, boatTotalRaces) == null
                  ? "-"
                  : `${patternRate(pattern, boatTotalRaces).toFixed(2)}%`}
              </td>
              <td className="payout">
                {pattern.avg_payout
                  ? `¥${pattern.avg_payout.toLocaleString()}`
                  : "-"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {wins && venueTotalRaces > 0 && (
        <p className="outcome-preview-note">
          {t("outcomePreview.denominatorNote", {
            boat: firstBoat,
            wins,
            total: venueTotalRaces.toLocaleString(),
          })}
        </p>
      )}

      <Link
        to={`/winning-technique?venue_code=${venueCode}&tab=outcome`}
        className="detail-link"
        onClick={() =>
          trackEvent("deep_link_click", {
            tab: "outcome",
            link_source: "outcome_pattern_preview",
          })
        }
      >
        {t("outcomePreview.detailLink", { venue: venueName })}
      </Link>
    </div>
  );
}

export default OutcomePatternPreviewTable;
