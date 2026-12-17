import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import TermHintButton from "../race/TermHintButton";
import { getIsRookie } from "../../services/predictionQueries5.js";
import "./RacerGradeBadge.css";

/**
 * 選手級別（A1/A2/B1/B2）バッジ。RacerTable・RacerCompactRowで共用する
 * （docs/design/racer-search-and-list/screens.md参照）
 */
function RacerGradeBadge({ grade }) {
  if (!grade) return null;
  return (
    <span className={`racer-grade-badge racer-grade-${grade.toLowerCase()}`}>
      {grade}
    </span>
  );
}

/**
 * 新人の札（記録上のデビューから2年以内、外枠の警報と同じ定義）。級・支部の札と並べて、塗りなしの濃い実線の丸い枠で見分ける（オーナー 2026-12-17「B2 実線」）。
 * 選手ページの見出しに置く。新人でなければ何も出さない。取得に失敗したときも札は出さない（級・名前など見出しの本体は読めるので、
 * 失敗の表示は足さず console に残す）。選手が替わったら作り直す（使い手は key={racerId} を付ける）
 */
export function RookieBadge({ racerId }) {
  const { t } = useTranslation();
  const [isRookie, setIsRookie] = useState(false);
  useEffect(() => {
    let live = true;
    if (!racerId) return undefined;
    getIsRookie(racerId)
      .then((r) => live && setIsRookie(r))
      .catch((e) => console.error("新人の札の材料を読み込めませんでした:", e));
    return () => {
      live = false;
    };
  }, [racerId]);
  if (!isRookie) return null;
  return (
    <span className="rookie-badge-wrap">
      <span className="rookie-badge" aria-label={t("rookieBadge.aria")}>
        {t("rookieBadge.label")}
      </span>
      <TermHintButton termKey="racerRookie" />
    </span>
  );
}

export default RacerGradeBadge;
