import { Link } from "react-router-dom";
import "./AccuracyDashboard.css";
import InCautionAccuracyChart from "./analysis/InCautionAccuracyChart";
import AiPredictionEntryLink from "./AiPredictionEntryLink.jsx";

const PAGE_TITLE = "成績 | 龍神レーダー";
const HISTORY_LINK = (
  <div className="history-link-container">
    <Link to="/accuracy/history" className="history-link">
      📅 旧モデルの月別成績アーカイブを見る
    </Link>
  </div>
);

/**
 * BOA-822（機能フラグの側、task 24・screens S-5）: 展開予測の的中率・会場別の表・旧イン崩れ指数の実績を外し、
 * イン崩れ注意度の段ごとの実績だけにする。旧3モデルの月別アーカイブへのリンクは残す（plan「URL」）
 */
function InCautionAccuracyDashboard() {
  return (
    <>
      <title>{PAGE_TITLE}</title>
      <meta
        name="description"
        content="龍神レーダーのイン崩れ注意度を、段ごとに実際の結果（1号艇が1着を逃した割合）と照らし合わせた実績を公開中。"
      />
      <link rel="canonical" href="https://www.boat-ai.jp/accuracy" />
      <div className="accuracy-dashboard">
        <div className="dashboard-header">
          <h2>📊 成績</h2>
        </div>
        <InCautionAccuracyChart />
        <AiPredictionEntryLink linkSource="accuracy" withNote block />
        {HISTORY_LINK}
      </div>
    </>
  );
}

// 旧の展開予測・イン崩れ指数の実績（機能の旗が false のときの枝）は、2026-11-27 の公開で使われなくなったので消した（部品化 L 組10、オーナー 12/7）
export default InCautionAccuracyDashboard;
