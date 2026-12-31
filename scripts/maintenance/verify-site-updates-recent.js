#!/usr/bin/env node
// 更新のお知らせの本体に入る分（siteUpdatesRecent.js）に、帯・NEW が見る期間の件が全部入っている
// 今の時刻に依存しない（データの最新の日付から数える。先の日付で書いた件のために1日余分に取る）
import assert from "node:assert/strict";
import { SITE_UPDATES } from "../../src/data/siteUpdates.js";
import { SITE_UPDATES_RECENT } from "../../src/data/siteUpdatesRecent.js";
import { BANNER_DAYS } from "../../src/pure/siteUpdates.js";

const newest = SITE_UPDATES.map((u) => u.date).sort().at(-1);
const cutoff = new Date(Date.parse(`${newest}T00:00:00Z`) - BANNER_DAYS * 86400000).toISOString().slice(0, 10);
const recent = new Set(SITE_UPDATES_RECENT.map((u) => u.id));
const missing = SITE_UPDATES.filter((u) => u.date >= cutoff && !recent.has(u.id)).map((u) => u.id);
assert.deepEqual(missing, [], `${cutoff} 以降の件は src/data/siteUpdatesRecent.js に入れる`);
console.log(`OK 本体の分 ${SITE_UPDATES_RECENT.length} 件に ${cutoff} 以降の全件が入っている（全 ${SITE_UPDATES.length} 件）`);
