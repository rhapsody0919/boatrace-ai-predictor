// i18n-allow-file: VenueGridPage.jsx が ja のときだけ描画する（初回訪問の動画案内が日本語のみ）
import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import GuideVideoPlayer from "./GuideVideoPlayer";
import "./FirstVisitGuideCard.css";

export default function FirstVisitGuideCard() {
  const { i18n } = useTranslation();
  const [visible, setVisible] = useState(true);

  if (i18n.language !== "ja") return null;
  if (!visible) return null;

  return (
    <div className="first-visit-guide-card">
      <button
        type="button"
        className="first-visit-guide-card__close"
        onClick={() => setVisible(false)}
        aria-label="閉じる"
      >
        ×
      </button>
      <p className="first-visit-guide-card__title">👋 初めての方へ</p>
      <p className="first-visit-guide-card__body">
        出走表の数字のどこを見ればいいかを、40秒の動画でご紹介します。AI予想の根拠や選手の流れも見られます。
      </p>
      <GuideVideoPlayer
        videoSrc="/videos/onboarding-flow.mp4"
        posterSrc="/videos/onboarding-flow-poster.jpg"
      />
      <Link to="/how-to-use" className="first-visit-guide-card__link">
        もっと詳しい使い方ガイドを見る →
      </Link>
    </div>
  );
}
