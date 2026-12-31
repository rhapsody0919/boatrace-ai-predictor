// 5号艇・6号艇アラートの札（「崩れやすい」の札 InCautionBadge と同じ形・同じ色。新しい色を作らない、オーナー 12/20）。
// 「3着以内の目安」で買い目ではない。断りは押した先（AI予想タブ）の節にある
// i18n-allow-file: ja だけ（呼び出し側が useOuterAlertBoats で ja のときだけ boats を渡す）
import "./InCautionBadge.css";
import { isOuterAlertLiveEnabled } from "../../config/featureFlags";
import { getTodayJST } from "../../utils/dateUtils";

/**
 * boats: [5], [6], [5, 6]（空なら何も出さない）。両方のレースは、どの画面でも1枚「5・6号艇アラート」にそろえる
 * （幅の狭い行で2枚が選手名・会場を押し潰す＝ファン評価の P2。取りまとめ 12/21）。
 * 展示後の値を出す旗が入った時は、朝の判定の札と分かるように「朝の」を付ける（narrow は「朝」の1字）
 */
export default function OuterAlertBadges({ boats, narrow = false }) {
  if (boats.length === 0) return null;
  const morning = isOuterAlertLiveEnabled(getTodayJST()) ? (narrow ? "朝" : "朝の") : "";
  return (
    <span className="in-caution-badge in-caution-badge--high" data-testid={`outer-alert-badge-${boats.join("-")}`}>
      <span aria-hidden="true">!</span>
      {morning}
      {boats.join("・")}号艇アラート
    </span>
  );
}
