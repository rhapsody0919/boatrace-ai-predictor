/**
 * ReturnedRacerList - 昨日の帰郷選手（BOA-402、screens.md C-9 / spec FR-14）
 *
 * 「前日の出走表にいたが、同一会場の開催が続いているのに当日の出走表から消えた選手」。
 * race_special_notes に理由の行があれば併記するが、**無くても行は出す**
 * （理由の有無で出し分けない）。
 */
import { useTranslation } from "react-i18next";
import RacerLink from "../race/assist/RacerLink";
import "./RacerPlainList.css";

// PC で段組みにする件数（目安、根拠なし）。7件なら1列でも約300px で間延びしない（G4 T-37 の審査）
const COLUMNS_MIN_ROWS = 10;

function ReturnedRacerList({ rows, suppressedVenues = [] }) {
  const { t } = useTranslation();
  return (
    <>
      <ul
        className={`racer-plain-list${rows.length >= COLUMNS_MIN_ROWS ? " racer-plain-list--columns" : ""}`}
      >
        {rows.map((row) => (
          <li
            key={`${row.venue_code}-${row.racer_id}`}
            className="racer-plain-list__item racer-plain-list__item--stacked"
          >
            <span className="racer-plain-list__name">
              <span className="racer-plain-list__id" translate="no">
                {row.racer_id}
              </span>
              <RacerLink racerId={row.racer_id}>{row.racer_name}</RacerLink>
            </span>
            <span className="racer-plain-list__meta">
              <span translate="no">{t(`venues.${row.venue_code}`)}</span>
            </span>
            {row.detail?.reason && (
              <span className="racer-plain-list__reason">
                {row.detail.reason}
              </span>
            )}
          </li>
        ))}
      </ul>
      {suppressedVenues.length > 0 && (
        <p className="racer-plain-list__warning">
          ⚠️ 次の会場は節の切り替わりと判定したため、帰郷の集計から除外しました:{" "}
          <span translate="no">
            {suppressedVenues.map((v) => t(`venues.${v}`)).join("、")}
          </span>
        </p>
      )}
    </>
  );
}

export default ReturnedRacerList;
