/**
 * OutcomePatternPreview - レース詳細ページ内の出現パターンプレビュー
 * AIデータ予想の下に、モデルが予測した1着コースの出現パターンを表示。
 * fixedBoat を渡すとその艇で固定する（イン崩れのタブは1号艇。タブの問い「1号艇が1着を逃すか」に合わせ、
 * AI の本命に依らない。AI 予想とイン崩れ注意度は別の部品、オーナー 12/12）。1号艇が欠場なら出さない
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFirstBoat, useOutcomeData } from "./OutcomePatternPreviewHooks.jsx";
import OutcomePatternPreviewTable from "./OutcomePatternPreviewTable.jsx";
import { boatWinsOf } from "../../pure/outcomePreview.js";
import { useBoat1Absent } from "../../hooks/useBoat1Absent.js";
import "./OutcomePatternPreview.css";

// 表の基準の艇。fixedBoat があればそれ、無ければ AI の本命。
// 1号艇に固定したとき、直前情報で1号艇が欠場ならカードと同じく出さない（走らない艇の1着の出目を並べない）
function usePreviewBoat({ prediction, selectedModel, fixedBoat, raceId }) {
  const pickedBoat = useFirstBoat(prediction, selectedModel);
  const boat1Absent = useBoat1Absent(fixedBoat === 1 ? raceId : null);
  if (fixedBoat === 1 && boat1Absent) return null;
  return fixedBoat ?? pickedBoat;
}

function OutcomePatternPreview({
  venueCode,
  venueName,
  prediction,
  selectedModel,
  fixedBoat,
  raceId,
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const firstBoat = usePreviewBoat({
    prediction,
    selectedModel,
    fixedBoat,
    raceId,
  });
  const { outcomeData, loading, error } = useOutcomeData(
    expanded,
    venueCode,
    firstBoat,
  );

  // firstBoat がない場合は表示しない
  if (firstBoat === null) {
    return null;
  }

  const patterns = outcomeData?.data?.[firstBoat] || [];
  const topPatterns = patterns.slice(0, 10);
  // 分母は切る前の全組の回数の和（分析ツールの出目分布の M レースと同じ。E-14）
  const boatTotalRaces = boatWinsOf(patterns);

  return (
    <div className="outcome-pattern-preview">
      <button className="expand-button" onClick={() => setExpanded(!expanded)}>
        <span className="chevron">{expanded ? "▼" : "▶"}</span>
        <h3>📊 {t("outcomePreview.title", { boat: firstBoat })}</h3>
      </button>

      {expanded && (
        <div className="preview-content">
          {loading && (
            <div className="loading">{t("outcomePreview.loading")}</div>
          )}

          {error && (
            <div className="error">
              {t("outcomePreview.error", { message: error })}
            </div>
          )}

          {!loading && !error && topPatterns.length > 0 && (
            <OutcomePatternPreviewTable
              topPatterns={topPatterns}
              firstBoat={firstBoat}
              boatTotalRaces={boatTotalRaces}
              venueTotalRaces={outcomeData.total_races}
              venueCode={venueCode}
              venueName={venueName}
            />
          )}

          {!loading && !error && topPatterns.length === 0 && (
            <div className="no-data">{t("outcomePreview.noData")}</div>
          )}
        </div>
      )}
    </div>
  );
}

export default OutcomePatternPreview;
