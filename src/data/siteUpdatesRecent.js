// 更新のお知らせのうち、本体の JS に入れる分（ヘッダーの NEW は直近7日、トップの帯は直近14日しか見ない）。
// 最新の日付から14日より新しい件は全部ここに入れる（scripts/maintenance/verify-site-updates-recent.js が見る）。
// 書き方は siteUpdates.js の頭
import m202701 from "./siteUpdates/2027-01.js";
import m202612i from "./siteUpdates/2026-12-9.js";
import m202612h from "./siteUpdates/2026-12-8.js";
import m202612g from "./siteUpdates/2026-12-7.js";
import m202612f from "./siteUpdates/2026-12-6.js";

export const SITE_UPDATES_RECENT = [...m202701, ...m202612i, ...m202612h, ...m202612g, ...m202612f];

export const SITE_MAKING = [
  { id: "analysis-tool", title: "データ分析ツールを見やすく" },
  { id: "racer-page", title: "選手ページの見直し" },
];
