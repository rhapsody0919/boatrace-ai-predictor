// 5号艇・6号艇アラートの札（「崩れやすい」の札 InCautionBadge と同じ形・同じ色。新しい色を作らない、オーナー 12/20）。
// 両方のレースは2枚並べる。「3着以内の目安」で買い目ではない。断りは押した先（AI予想タブ）の節にある
// i18n-allow-file: ja だけ（呼び出し側が useOuterAlertBoats で ja のときだけ boats を渡す）
import "./InCautionBadge.css";

/** boats: [5], [6], [5, 6]（空なら何も出さない） */
export default function OuterAlertBadges({ boats }) {
  return boats.map((boat) => (
    <span key={boat} className="in-caution-badge in-caution-badge--high" data-testid={`outer-alert-badge-${boat}`}>
      <span aria-hidden="true">!</span>
      {boat}号艇アラート
    </span>
  ));
}
