// ライト/ダークテーマの現在値・切替を扱うフック（ADR 0016）
// 実際に現在値の表示・切替UIが必要なコンポーネント（ThemeToggle等）のみが使用する。
// 他のコンポーネントはCSS変数（design-tokens.css）の自動反映に任せ、このフックを購読する必要はない。

import { useSyncExternalStore } from "react";
import { getTheme, setTheme, subscribe } from "../utils/theme";

export function useTheme() {
  // 端末の保存はサーバーで分からないので、静的な描画と hydrate の1回目は未選択（null）にする
  const theme = useSyncExternalStore(subscribe, getTheme, () => null);
  return [theme, setTheme];
}
