import { Link } from "react-router-dom";
import { formatDateObject } from "../utils/formatters";

// 展開予測の的中率は出さないので、日付とレース数だけの1段に詰め、
// PC では横に折り返して並べる（G4 T-46。ほぼ空の2段のカードが縦に28日ぶん並んでいた）
function DateCard({ dateInfo }) {
  return (
    <Link to={`/races/${dateInfo.date}`} className="date-card date-card--compact">
      <div className="date-card-header">
        <h3>{formatDateObject(dateInfo.date).short}</h3>
        <span
          className={`race-count${
            dateInfo.finishedRaces < dateInfo.totalRaces ? " race-count--partial" : ""
          }`}
        >
          {dateInfo.finishedRaces}/{dateInfo.totalRaces} レース完了
        </span>
        <span className="date-card-arrow" aria-hidden="true">
          →
        </span>
      </div>
    </Link>
  );
}

export function MonthGroup({ dates, isExpanded, onToggle }) {
  return (
    <div className="month-group">
      <div className="month-header" onClick={onToggle}>
        <div className="month-title">
          <span className="expand-icon">{isExpanded ? "▼" : "▶"}</span>
          <h2>📅 {formatDateObject(dates[0].date).yearMonth}</h2>
        </div>
        <div className="month-summary">{dates.length}日分</div>
      </div>

      {isExpanded && (
        <div className="dates-list dates-list--compact">
          {dates.map((dateInfo) => (
            <DateCard key={dateInfo.date} dateInfo={dateInfo} />
          ))}
        </div>
      )}
    </div>
  );
}
