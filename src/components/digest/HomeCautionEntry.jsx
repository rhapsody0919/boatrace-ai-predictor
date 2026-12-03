/**
 * トップの最初の画面の近くに置く、/today のイン崩れ注意度の一覧（崩れやすい・堅め）への入口（日和の「ガチガチ／穴レース検索」に
 * あたる問いへの答え。docs/proposal/hiyori-retention-needs-2026-11.md）。375px で /today へのリンクが約3画面下にあり、
 * 札の文がレースの一覧を言っていなかった。置き場は締切が近いレースの直下。
 * 予想は出さない（行き先の名前と段の札だけ。値は行き先が出す）。段の語を出すので「保証しない」を添える（i18n-glossary の段の語の条件）。
 * 締切のカード（金の左線）と同じ形にすると「4件目のレース」に見えたので、枠線だけにする（visual-designer 2026-12-03）。
 * 行き先が ja 専用なので、置く側が ja のときだけ出す。
 */
import { Link } from "react-router-dom";
import InCautionBadge from "../race/InCautionBadge";
import "./HomeCautionEntry.css";

// i18n-allow-start: ja のときだけ出す入口（遷移先の /today が ja 専用）
export default function HomeCautionEntry() {
  return (
    <Link to="/today#in-caution" className="home-caution-entry">
      <span className="home-caution-entry__label">
        <InCautionBadge level="high" />
        <InCautionBadge level="low" />
        <span>今日のレース一覧</span>
      </span>
      <span className="home-caution-entry__desc">
        締切の早い順。結果を保証するものではありません
      </span>
    </Link>
  );
}
// i18n-allow-end
