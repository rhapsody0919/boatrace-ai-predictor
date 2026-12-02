/**
 * VenueTechniqueTable - 会場ページの「決まり手（全レースのうちの割合）」の表と、恵まれの注記（VenueCharacteristicsCard から分けた）。
 * 全国の列の「?」を試験で描けるように、重い import（VenueCharacteristicsDetails）を持つカードから分けた（定義の統一 E-4b）
 */
import { formatCount, formatRate } from "../../utils/venueSummary";
import TermHintButton from "../race/TermHintButton";

const TABLE_TECHNIQUES = ["nige", "sashi", "makuri", "makurizashi", "nuki"];

export default function VenueTechniqueTable({ t, venue, national }) {
  return (
    <>
      <h3 className="venue-characteristics-subtitle">
        {t("venueCharacteristics.techniqueTitle")}
      </h3>
      <table
        className="venue-technique-table"
        data-testid="venue-technique-table"
      >
        <thead>
          <tr>
            <th scope="col">{t("venueCharacteristics.techniqueName")}</th>
            <th scope="col">{t("venueCharacteristics.techniqueVenue")}</th>
            <th scope="col">
              {t("venueCharacteristics.techniqueNational")}
              {/* 全国はこの会場を含む全24会場（定義の統一 §3.2 の2） */}
              <TermHintButton termKey="venueNationalTechnique" />
            </th>
          </tr>
        </thead>
        <tbody>
          {TABLE_TECHNIQUES.map((slug) => (
            <tr key={slug}>
              <th scope="row">{t(`techniques.${slug}`)}</th>
              <td>{formatRate(venue.techniques[slug].rate)}%</td>
              <td>{formatRate(national.techniques[slug].rate)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="venue-characteristics-note">
        {t("venueCharacteristics.megumareNote", {
          races: formatCount(venue.races),
          count: venue.techniques.megumare.count,
          nationalRaces: formatCount(national.races),
          nationalCount: formatCount(national.techniques.megumare.count),
        })}
      </p>
    </>
  );
}
