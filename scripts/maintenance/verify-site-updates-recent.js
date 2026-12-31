#!/usr/bin/env node
// 更新のお知らせの本体に入る分（siteUpdatesRecent.js）に、帯・NEW が見る期間の件が全部入っている
// 今の時刻に依存しない（データの最新の日付から数える。先の日付で書いた件のために1日余分に取る）
import assert from "node:assert/strict";
import { SITE_MAKING, SITE_UPDATES } from "../../src/data/siteUpdates.js";
import { SITE_MAKING as RECENT_MAKING, SITE_UPDATES_RECENT } from "../../src/data/siteUpdatesRecent.js";
import { BANNER_DAYS } from "../../src/pure/siteUpdates.js";

const newest = SITE_UPDATES.map((u) => u.date).sort().at(-1);
const cutoff = new Date(Date.parse(`${newest}T00:00:00Z`) - BANNER_DAYS * 86400000).toISOString().slice(0, 10);
const recent = new Set(SITE_UPDATES_RECENT.map((u) => u.id));
const missing = SITE_UPDATES.filter((u) => u.date >= cutoff && !recent.has(u.id)).map((u) => u.id);
assert.deepEqual(missing, [], `${cutoff} 以降の件は src/data/siteUpdatesRecent.js に入れる`);
// 全件は過去の分が減らず、新しい日付から並び、id が重ならない。本体の分は全件の頭と同じ並び
// 425 はこの分け方を入れた時（2026-12-31）の件数。お知らせは足すだけなので、下回るのは月のファイルの抜け
assert.ok(SITE_UPDATES.length >= 425, `全件が減っている: ${SITE_UPDATES.length}`);
assert.deepEqual(SITE_UPDATES.map((u) => u.date), SITE_UPDATES.map((u) => u.date).sort().reverse(), "新しい日付から並べる");
assert.equal(new Set(SITE_UPDATES.map((u) => u.id)).size, SITE_UPDATES.length, "id が重なる");
assert.deepEqual(SITE_UPDATES_RECENT, SITE_UPDATES.slice(0, SITE_UPDATES_RECENT.length), "本体の分は全件の頭と同じ並びにする");

// 今つくっている物は本体の分のファイルが持ち、全件の側は同じ物を出し直す
assert.equal(SITE_MAKING, RECENT_MAKING);
assert.ok(SITE_MAKING.length > 0, "今つくっている物は1件以上");
for (const m of SITE_MAKING) {
  assert.match(m.id, /^[a-z0-9-]+$/, "SITE_MAKING の id は英小文字・数字・ハイフン");
  assert.ok(m.title, `SITE_MAKING の ${m.id} に title が無い`);
}

console.log(`OK 本体の分 ${SITE_UPDATES_RECENT.length} 件に ${cutoff} 以降の全件が入っている（全 ${SITE_UPDATES.length} 件）`);
