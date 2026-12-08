import { BOAT_COLORS, getBoatChipBackground } from "../../utils/colors";
import "./BoatBadge.css";

/**
 * 艇番バッジ（公式の艇色の丸）。サイズは既定・sm・xs。
 * オッズ一覧タブ（RaceOddsListTab）から切り出して共用する（BOA-271）。クラス名は
 * 切り出し前の rol- のまま（見た目と e2e のセレクタを変えないため。App.css の .boat-badge とは別物）
 * 表・一覧の艇番の正（M 規則4、design-system.md 決まり7、オーナー 2026-12-07）。地は白文字を載せる3・4・6号艇だけ濃い色
 * （getBoatChipBackground。四角の札と同じ）、1号艇の白い丸は輪郭を濃くして地に溶けないようにする
 */
// className は使う側の印（e2e のセレクタ・配置）を残すためだけに足す。見た目は rol-boat-badge が決める
export default function BoatBadge({ n, size, className }) {
  const color = BOAT_COLORS[n] || {};
  return (
    <span
      className={`rol-boat-badge${size ? ` rol-boat-badge-${size}` : ""}${Number(n) === 1 ? " rol-boat-badge--white" : ""}${className ? ` ${className}` : ""}`}
      style={{ background: getBoatChipBackground(n), color: color.text }}
    >
      {n}
    </span>
  );
}
