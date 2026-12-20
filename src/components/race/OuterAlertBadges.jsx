// 5号艇・6号艇アラートの札（「崩れやすい」の札 InCautionBadge と同じ形・同じ色。新しい色を作らない、オーナー 12/20）。
// 「3着以内の目安」で買い目ではない。断りは押した先（AI予想タブ）の節にある
// i18n-allow-file: ja だけ（呼び出し側が useOuterAlertBoats で ja のときだけ boats を渡す）
import "./InCautionBadge.css";

/**
 * boats: [5], [6], [5, 6]（空なら何も出さない）。merge を付けると両方のレースは1枚「5・6号艇アラート」にする
 * （幅の狭い一覧の行で、札2枚が選手名を押し潰す＝ファン評価の P2）
 */
export default function OuterAlertBadges({ boats, merge = false }) {
  const groups = merge && boats.length > 1 ? [boats] : boats.map((b) => [b]);
  return groups.map((g) => (
    <span key={g.join("")} className="in-caution-badge in-caution-badge--high" data-testid={`outer-alert-badge-${g.join("-")}`}>
      <span aria-hidden="true">!</span>
      {g.join("・")}号艇アラート
    </span>
  ));
}
