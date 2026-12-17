import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import TermHintButton from "../race/TermHintButton";
import { getRacerRookieYear } from "../../services/racerQueries5.js";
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
 * 新人の札（公式の登録期から「1年目」「2年目」。判定は src/pure/rookieYear.js、オーナー 2026-12-17）。級・支部の札と並べて、塗りなしの濃い実線の丸い枠で見分ける（オーナー 2026-12-17「B2 実線」）。
 * 選手ページの見出しに置く。新人でなければ何も出さない。取得に失敗したときも札は出さない（級・名前など見出しの本体は読めるので、
 * 失敗の表示は足さず console に残す）。選手が替わったら作り直す（使い手は key={racerId} を付ける）
 */
export function RookieBadge({ racerId }) {
  const { t } = useTranslation();
  const [rookie, setRookie] = useState(null);
  useEffect(() => {
    let live = true;
    if (!racerId) return undefined;
    getRacerRookieYear(racerId)
      .then((r) => live && setRookie(r))
      .catch((e) => console.error("新人の札の材料を読み込めませんでした:", e));
    return () => {
      live = false;
    };
  }, [racerId]);
  if (rookie === null) return null;
  const { year, period } = rookie;
  return (
    <span className="rookie-badge-wrap">
      <span className="rookie-badge" aria-label={t("rookieBadge.aria", { year })}>
        {t("rookieBadge.year", { year })}
      </span>
      <TermHintButton termKey="racerRookie" explanation={t("rookieBadge.more", { period, year })} />
    </span>
  );
}

/**
 * 出走表の「級別・勝率」のセルの新人の札（1年目・2年目）。選手ページの札と同じ実線の丸い枠で、字は入れ物に合わせた小さい版。
 * 狭いセルなので「?」は付けない（定義は選手ページの札の「?」）。year が無ければ、reserve のときだけ見えない札（高さの確保）、そうでなければ何も出さない
 */
export function RookieYearTag({ year, reserve = false }) {
  const { t } = useTranslation();
  if (year !== 1 && year !== 2) {
    // 同じレースの別の艇に札があるときだけ、見えない札で同じ高さを取る（出走表の段をそろえる）
    return reserve ? (
      <span className="rookie-badge rookie-badge--cell rookie-badge--reserve" aria-hidden="true">
        {t("rookieBadge.year", { year: 1 })}
      </span>
    ) : null;
  }
  return (
    <span className="rookie-badge rookie-badge--cell" aria-label={t("rookieBadge.aria", { year })}>
      {t("rookieBadge.year", { year })}
    </span>
  );
}

export default RacerGradeBadge;
