import { useNavigate, Link } from "react-router-dom";
import RacerGradeBadge from "./RacerGradeBadge";
import HorizontalScrollButtons from "../common/HorizontalScrollButtons";
import { useHorizontalScrollHint } from "../../hooks/useHorizontalScrollHint";
import { COLUMNS } from "./racerColumns";
import "./RacerTable.css";

// 数字の列（右揃え）。列の定義（racerColumns.js）は URL の sort のキーと共用なので、ここで持つ
const NUMERIC_KEYS = new Set([
  "height_cm",
  "weight_kg",
  "registration_period",
  "winRate",
  "age",
]);

/**
 * デスクトップ用のソート可能な選手一覧テーブル（docs/design/racer-search-and-list/）。
 * `racers`は表示対象1ページ分（ソート・フィルタ・ページングは呼び出し側で適用済み）
 */
function RacerTable({ racers, sortKey, sortDir, onSortChange }) {
  const navigate = useNavigate();
  // 768px では表が箱より広く、右が黙って切れていた。選手名の列を固定し、続きの手がかりを出す
  const {
    ref: scrollRef,
    hasMore,
    hasLess,
    update: updateScroll,
    scrollRight,
    scrollLeft,
  } = useHorizontalScrollHint([racers.length]);

  return (
    <div
      className={`racer-table-wrap hscroll-hint${hasMore ? " has-more" : ""}`}
    >
      <HorizontalScrollButtons
        hasMore={hasMore}
        hasLess={hasLess}
        onMore={scrollRight}
        onLess={scrollLeft}
      />
      <div className="racer-table-scroll" ref={scrollRef} onScroll={updateScroll}>
        <table className="racer-table">
          <thead>
            <tr>
              {COLUMNS.map((col) => (
                <th
                  key={col.key}
                  className={[
                    sortKey === col.key ? "is-sorted" : "",
                    NUMERIC_KEYS.has(col.key) ? "is-num" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={col.sortable ? () => onSortChange(col.key) : undefined}
                  style={col.sortable ? { cursor: "pointer" } : undefined}
                >
                  {col.label}
                  {col.sortable && sortKey === col.key && (
                    <span className="racer-table-sort-arrow">
                      {sortDir === "asc" ? "▲" : "▼"}
                    </span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {racers.map((racer) => (
              <tr
                key={racer.racer_id}
                onClick={() => navigate(`/racer/${racer.racer_id}`)}
              >
                <td className="racer-table-name-cell">
                  <Link
                    to={`/racer/${racer.racer_id}`}
                    onClick={(e) => e.stopPropagation()}
                    translate="no"
                  >
                    {racer.name?.replace(/\s+/g, "")}
                  </Link>
                </td>
                <td>{racer.branch ?? "-"}</td>
                <td className="is-num">{racer.height_cm != null ? `${racer.height_cm}cm` : "-"}</td>
                <td className="is-num">{racer.weight_kg != null ? `${racer.weight_kg}kg` : "-"}</td>
                <td>
                  {racer.grade ? <RacerGradeBadge grade={racer.grade} /> : "-"}
                </td>
                <td className="is-num">{racer.registration_period ?? "-"}</td>
                <td>{racer.hometown ?? "-"}</td>
                <td className="is-num">{racer.winRate != null ? racer.winRate.toFixed(2) : "-"}</td>
                <td className="is-num">{racer.age ?? "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default RacerTable;
