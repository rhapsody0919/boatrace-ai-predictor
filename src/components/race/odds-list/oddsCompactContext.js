import { createContext } from "react";

/**
 * オッズ一覧の「詰めた並び」の合図（/my のオッズ部品が true にする。レース詳細は既定の false のまま）。
 * 3連単の表を、1着ごとのブロックの中の「2着-3着」を縦の一覧（組番のバッジ2つ＋値）にして、
 * 幅に応じて 6列／3列／1着の切り替え＋2列×10 に並べ替える（design.md §5）
 */
export const OddsCompactContext = createContext(false);
