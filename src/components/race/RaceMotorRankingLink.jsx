/**
 * レース詳細のモータータブの末尾の1行: この会場の全モーターのランキング（分析の「モーターランキング」）への案内。
 * モーターの話はモータータブにまとめ、会場タブは会場の特徴だけにする（取りまとめ 2026-12-15、オーナー「今節のモーターランキングへの動線があっても良い」）。
 * 見た目は会場タブへの案内の1行（race-venue-moved、#4934）と同じ。押せる範囲は高さ 44px。
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import "./RaceMotorRankingLink.css";

export default function RaceMotorRankingLink({ venueCode }) {
  const { t } = useTranslation();
  const localize = useLocalizedPath();
  if (venueCode === null || venueCode === undefined || venueCode === "") return null;
  return (
    <p className="race-motor-ranking-link" data-testid="race-motor-ranking-link">
      <Link
        className="race-motor-ranking-link__btn"
        to={localize(`/winning-technique?tab=motorranking&venue_code=${venueCode}`)}
      >
        {t("raceMotorRankingLink")} →
      </Link>
    </p>
  );
}
