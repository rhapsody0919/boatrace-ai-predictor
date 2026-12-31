import { createContext } from "react";

/**
 * レース詳細のタブの帯のすぐ下（タブの中身の上）に差し込む物。値は { node, tabId }。
 * tabId があれば、そのタブの時だけ見せる（ほかのタブでは隠すだけで外さない。戻った時に読み込み直さず、開いた形も残る）。
 * tabId が無ければ、どのタブでも見せる。値が無ければ何も出ない
 */
export const UnderTabsSlot = createContext(null);
