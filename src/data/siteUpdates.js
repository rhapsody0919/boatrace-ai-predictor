// 更新のお知らせ（/updates・ja のトップの帯・メニュー）の中身。設計: docs/design/site-updates/
// 書き手は毎朝の定期の作業（docs/design/site-updates/spec.md の「書き手」）。候補は scripts/maintenance/site-updates-candidates.js が出す。
// 形と禁止語は scripts/maintenance/verify-site-updates.js が見る。
//
// 【新しい月・新しいファイルを足す所は siteUpdatesRecent.js。このファイルには足さない】
// 例: 2027-01.js を作ったら、siteUpdatesRecent.js に次の2行（並びは新しい物を前に）
//   import m202701 from "./siteUpdates/2027-01.js";
//   export const SITE_UPDATES_RECENT = [...m202701, ...m202612i, /* 以下そのまま */];
//
// 中身は月ごとのファイル（src/data/siteUpdates/YYYY-MM.js）に書く。1ファイルが大きさの線（実質400行）に近づいたら、
// その月を YYYY-MM-2.js のように分けて、同じく siteUpdatesRecent.js に足す。
// ここは /updates と機械だけが読む全件。ヘッダーの NEW と帯は siteUpdatesRecent.js（本体の JS に入る分）だけを読むので、
// 最新の日付から14日より古くなったファイルは、recent からここへ移す（移し忘れは本体が重いままになるだけで、表示は変わらない）
//
// - 並びは date の新しい順（同じ日は書いた順）
// - date は本番に出た日（JST、ADR-0106 の定時）
// - kind: "feature"（新機能）| "improvement"（改善）| "minor"（細かい改善。月ごとに畳み、帯と NEW に出さない）
// - id は変えない（帯の×の記録に使う）。title は40字・body は90字まで。minor は body を書かない
// - path は「見てみる」の行き先（ja のパス）。blogId は src/data/blog-posts/{id}.json
// - prs は元の PR の番号（画面には出さない。候補の機械が既出を外すのに使う）
import { SITE_UPDATES_RECENT } from "./siteUpdatesRecent.js";
import m202612e from "./siteUpdates/2026-12-5.js";
import m202612d from "./siteUpdates/2026-12-4.js";
import m202612c from "./siteUpdates/2026-12-3.js";
import m202612b from "./siteUpdates/2026-12-2.js";
import m202612 from "./siteUpdates/2026-12.js";
import m202611c from "./siteUpdates/2026-11-3.js";
import m202611b from "./siteUpdates/2026-11-2.js";
import m202611 from "./siteUpdates/2026-11.js";
import m202610 from "./siteUpdates/2026-10.js";

export { SITE_MAKING } from "./siteUpdatesRecent.js";

export const SITE_UPDATES = [...SITE_UPDATES_RECENT, ...m202612e, ...m202612d, ...m202612c, ...m202612b, ...m202612, ...m202611c, ...m202611b, ...m202611, ...m202610];
