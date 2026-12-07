/**
 * PredictionPanel の共有文・SNSシェアボタン・会場攻略ガイドリンク
 */
import { Link } from "react-router-dom";
import { SocialShareButtons } from "../SocialShareButtons";
import { shareUrlFor } from "../../utils/share";
import { getVenueGuidePath } from "../../utils/venueUtils";

// 注意度の文面は本命・推奨を書かないので「AI予想」のタグを付けない
const SHARE_HASHTAGS = ["ボートレース", "龍神レーダー"];

/** SNSシェアボタン（共有文が無い＝結果確定後は出さない。BOA-754） */
export function ShareSection({
  shareTitle,
  pathname,
  search,
  analysisRaceId,
  isFinished,
}) {
  if (!shareTitle) return null;
  return (
    <div className="social-share-wrapper">
      <SocialShareButtons
        // 今見ているレース（言語・選んだタブ・艇込み）を共有する（BOA-691）
        shareUrl={shareUrlFor(`${pathname}${search}`)}
        title={shareTitle}
        raceId={analysisRaceId}
        shareKind={isFinished ? "result" : "prediction"}
        hashtags={SHARE_HASHTAGS}
        size={40}
      />
    </div>
  );
}

/** 会場攻略ガイドリンク */
export function VenueGuideLink({ venueCode, venueName, t }) {
  if (!venueCode || !getVenueGuidePath(venueCode)) return null;
  return (
    <div className="venue-guide-link">
      <Link to={getVenueGuidePath(venueCode)}>
        <span className="venue-guide-icon">&#x1F4D6;</span>
        <div className="venue-guide-content">
          <span className="venue-guide-title">
            {t("panel.venueGuideLink", {
              venue: venueCode
                ? t(`venues.${venueCode}`, venueName)
                : venueName,
            })}
          </span>
          <span className="venue-guide-desc">{t("panel.venueGuideDesc")}</span>
        </div>
        <span className="venue-guide-arrow">&rarr;</span>
      </Link>
    </div>
  );
}
