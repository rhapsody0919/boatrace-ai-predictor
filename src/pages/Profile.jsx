import { useNavigate } from "react-router-dom";
import Header from "../components/Header";
import { useSocialMeta } from "../hooks/useSocialMeta";
import { useLocalizedPath } from "../hooks/useLocalizedPath";
import { SOCIAL_META, UPDATED_ON } from "./ProfileSchema";
import { ProfileHead } from "./ProfileHead";
import {
  ProfileCardSection,
  ProfileStorySections,
  ProfileFeedbackSection,
} from "./ProfileSections";
import "./Profile.css";

// "2026-12-23" → "2026年12月23日"（構造化データの dateModified と同じ日を本文に出す）
const [year, month, day] = UPDATED_ON.split("-").map(Number);
const UPDATED_LABEL = `${year}年${month}月${day}日`;

export default function Profile() {
  const navigate = useNavigate();
  const localize = useLocalizedPath();

  useSocialMeta(SOCIAL_META);

  return (
    <>
      <ProfileHead />

      <Header />

      <div className="profile-container">
        {/* 運営の法人の名（オーナー 2026-12-23「法人の名前だけでよい」。所在地・代表者・連絡先は載せない）はカードの3行目 */}
        <div className="profile-header">
          <h1>
            <span className="profile-phrase">
              <span translate="no">龍神レーダー</span>の
            </span>
            <span className="profile-phrase">運営者と開発者</span>
          </h1>
          <ProfileCardSection />
        </div>

        <ProfileStorySections />
        <ProfileFeedbackSection />

        {/* CTA。飛び先はトップ（今日の開催）なので、呼び名もそれに合わせる */}
        <div className="profile-cta">
          <button
            type="button"
            onClick={() => navigate(localize("/"))}
            className="cta-button"
          >
            今日のレースを見る
          </button>
        </div>

        <footer className="profile-note">
          <p className="profile-updated">最終更新: {UPDATED_LABEL}</p>
          <p>舟券の投票は、日本国内に住む20歳以上の方だけができます。</p>
        </footer>
      </div>
    </>
  );
}
