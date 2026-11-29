// i18n-allow-file: /races/:date は ja 専用のページ（TRANSLATED_PATHS に無い）で、そこだけで描く
/**
 * 開催日の全場の結果・配当の一覧（/races/:date、BOA-1723）。公式の「払戻金一覧」を下敷きに、会場ごとに
 * R・3連単の組番・払戻金・人気・決まり手を並べる。データはページが既に取った getPredictions の races。
 */
import { Link } from "react-router-dom";
import {
  buildDateResultsList,
  hasAnyResult,
  RESULT_ROW,
} from "../../pure/dateResultsList";
import { formatCount } from "../../pure/dataFormat";
import { isNoRaceResult } from "../../utils/raceResultUsable";
import { isRaceCancelled } from "../../utils/raceCancellation";
import "./DateResultsList.css";

const JUDGES = { isNoRace: isNoRaceResult, isCancelled: isRaceCancelled };

const NOTE = {
  [RESULT_ROW.NO_RACE]: "不成立",
  [RESULT_ROW.CANCELLED]: "中止",
  [RESULT_ROW.PENDING]: "結果待ち",
};

function ResultRow({ row }) {
  if (row.kind !== RESULT_ROW.RESULT) {
    return (
      <tr>
        <th scope="row">{row.raceNumber}R</th>
        <td colSpan={4} className="date-results__note">
          {NOTE[row.kind]}
        </td>
      </tr>
    );
  }
  return (
    <tr data-testid="date-results-row">
      <th scope="row">
        <Link to={`/race/${row.raceId}?tab=result`}>{row.raceNumber}R</Link>
      </th>
      <td className="date-results__order">{row.order.join("-")}</td>
      <td className="date-results__num">
        {row.amount != null ? `¥${formatCount(row.amount)}` : "-"}
      </td>
      <td className="date-results__num">
        {row.popularity != null ? `${row.popularity}人気` : "-"}
      </td>
      <td>{row.technique ?? "-"}</td>
    </tr>
  );
}

export default function DateResultsList({ races, date }) {
  const venues = buildDateResultsList(races, JUDGES);
  if (!hasAnyResult(venues)) return null;
  return (
    <section className="date-results" aria-labelledby="date-results-title">
      <h2 id="date-results-title">全場のレース結果・配当</h2>
      <div className="date-results__grid">
        {venues.map((v) => (
          <section
            key={v.venueCode}
            className="date-results__venue"
            data-testid="date-results-venue"
          >
            <h3>
              <Link to={`/races/${date}/${v.venueCode}`}>{v.venueName}</Link>
            </h3>
            <table>
              <thead>
                <tr>
                  <th scope="col">R</th>
                  <th scope="col">3連単</th>
                  <th scope="col">払戻金</th>
                  <th scope="col">人気</th>
                  <th scope="col">決まり手</th>
                </tr>
              </thead>
              <tbody>
                {v.rows.map((row) => (
                  <ResultRow key={row.raceNumber} row={row} />
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </section>
  );
}
