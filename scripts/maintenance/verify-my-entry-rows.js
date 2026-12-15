#!/usr/bin/env node
/**
 * /my の出走表の行の選び（myEntryRows.js）が、既定＝全部の行・表の順のまま絞る・最後の1行を隠させない・知らない行を保存に残すことを照らす。
 *
 * 崩れると、選んだ行が次のレースで消える・0行の表が出る・古い版で選び直すと新しい版で足した行の選びが消える
 * （オーナー 2026-12-15「出走表はmyの中でも何を入れるかをカスタマイズ」、案 my-entry-rows/proposal.md §1-3）。
 *
 *   node scripts/maintenance/verify-my-entry-rows.js
 */
import assert from "node:assert/strict";
import { normalizeLayout, parseLayout, serializeLayout } from "../../src/pure/indicatorLayout.js";
import {
  ENTRY_ROW_GROUPS, ENTRY_ROW_KEYS, ENTRY_TABLE_CARD, resetEntryRows, selectedRowKeys, setEntryRow, visibleEntryRows,
} from "../../src/pure/myEntryRows.js";

const today = "2026-12-15";
const SCENE = "myRace";
// 部品の表は呼び手が渡す（myRaceParts.js への登録は部品の中身と同じ PR で）。ここでは出走表と1部品だけの表
const KNOWN = new Set([ENTRY_TABLE_CARD, "myRace.before"]);
const keep = (item) => item;
const catalog = {
  defaults: [{ card: "myRace.before" }, { card: ENTRY_TABLE_CARD }],
  aliases: {},
  isKnown: (card) => KNOWN.has(card),
  isValid: (item) => item.params === undefined,
  subjectKey: (item) => item.card,
  pruneItem: keep,
  drawItem: keep,
};
const tableRows = ENTRY_ROW_KEYS.map((key) => ({ key }));
const keysOf = (rows) => rows.map((r) => r.key);
const entryOf = (items) => items.find((it) => it.card === ENTRY_TABLE_CARD);

// 行の一覧: 重ならない・まとまりの順に並べた物が表の順
assert.equal(new Set(ENTRY_ROW_KEYS).size, ENTRY_ROW_KEYS.length, "行の key は重ならない");
assert.deepEqual([...ENTRY_ROW_KEYS], ENTRY_ROW_GROUPS.flatMap((g) => g.rows));
assert.ok(!ENTRY_ROW_KEYS.includes("exSt") && !ENTRY_ROW_KEYS.includes("exhibition"), "直前の行は最初の版に入れない（/my に直前情報の部品がある）");

// 既定（indicators が無い）は全部の行
assert.equal(selectedRowKeys({ card: ENTRY_TABLE_CARD }), null);
assert.deepEqual(keysOf(visibleEntryRows(tableRows, { card: ENTRY_TABLE_CARD })), ENTRY_ROW_KEYS);

// 隠す: 保存が無い人も既定の並びの上で隠せる。残りは表の順のまま
const hid = setEntryRow(null, "twoRate", false, catalog, today);
assert.equal(hid.result, "changed");
assert.equal(hid.items.length, 2, "既定の並びを保つ（最初の1回で部品が消えない）");
assert.deepEqual(keysOf(visibleEntryRows(tableRows, entryOf(hid.items))), ENTRY_ROW_KEYS.filter((k) => k !== "twoRate"));

// 出す: 押した順でなく表の順で描く
const one = { card: ENTRY_TABLE_CARD, indicators: ["motor"] };
const shown = setEntryRow([one], "winRate", true, catalog, today);
assert.deepEqual(keysOf(visibleEntryRows(tableRows, entryOf(shown.items))), ["winRate", "motor"], "表の順");

// 最後の1行は隠せない
const last = setEntryRow([one], "motor", false, catalog, today);
assert.equal(last.result, "last");
assert.deepEqual(entryOf(last.items).indicators, ["motor"]);

// 知らない key は選べないが、保存の中の知らない key は残す（新しい版で足した行の選びを古い版が消さない）
assert.equal(setEntryRow([one], "noSuchRow", true, catalog, today).result, "unknown");
const future = { card: ENTRY_TABLE_CARD, indicators: ["motor", "futureRow"] };
const kept = setEntryRow([future], "winRate", true, catalog, today);
assert.ok(entryOf(kept.items).indicators.includes("futureRow"), "知らない行の選びを残す");
assert.equal(setEntryRow([future], "motor", false, catalog, today).result, "last", "知らない行だけが残る選びは0行と同じ");
const hidKept = setEntryRow([{ card: ENTRY_TABLE_CARD, indicators: ["motor", "winRate", "futureRow"] }], "winRate", false, catalog, today);
assert.deepEqual(entryOf(hidKept.items).indicators, ["motor", "futureRow"], "隠すときも知らない行の選びを残す");
assert.equal(selectedRowKeys({ card: ENTRY_TABLE_CARD, indicators: ["futureRow"] }), null, "知らない行だけなら既定");
assert.deepEqual([...selectedRowKeys(future)], ["motor"], "描く時は知らない行を外す");

// 知っている行が1つも無い保存・壊れた indicators は全部の行で描く（0行の表を出さない）
assert.deepEqual(keysOf(visibleEntryRows(tableRows, { card: ENTRY_TABLE_CARD, indicators: ["futureRow"] })), ENTRY_ROW_KEYS);
assert.deepEqual(keysOf(visibleEntryRows(tableRows, { card: ENTRY_TABLE_CARD, indicators: "motor" })), ENTRY_ROW_KEYS);
assert.deepEqual(keysOf(visibleEntryRows(tableRows, { card: ENTRY_TABLE_CARD, indicators: [1, null] })), ENTRY_ROW_KEYS);
// 表に無い行（会場で取れない等）を選んでいても、残りの選んだ行は出す
assert.deepEqual(keysOf(visibleEntryRows([{ key: "motor" }], { card: ENTRY_TABLE_CARD, indicators: ["motor", "winRate"] })), ["motor"]);

// 選んだ行がどれもこの表に無ければ全部の行（0行の表を出さない）
assert.deepEqual(keysOf(visibleEntryRows([{ key: "winRate" }], one)), ["winRate"]);

// 出走表の部品が並びに無ければ何もしない
assert.equal(setEntryRow([{ card: "myRace.before" }], "motor", true, catalog, today).result, "missing");
assert.equal(resetEntryRows([{ card: "myRace.before" }], catalog, today).result, "missing");

// 全部の行に戻す: indicators を消すだけ。ほかの部品と並びは変えない
const reset = resetEntryRows([{ card: "myRace.before" }, one], catalog, today);
assert.equal(reset.result, "reset");
assert.deepEqual(reset.items, [{ card: "myRace.before" }, { card: ENTRY_TABLE_CARD }]);

// 保存して読み直しても選びが残る（indicatorLayout の保存の形のまま）
const saved = normalizeLayout(parseLayout(serializeLayout(SCENE, shown.items), SCENE), catalog, today);
assert.equal(saved.status, "saved");
assert.deepEqual(entryOf(saved.items).indicators, ["motor", "winRate"]);

console.log("OK: verify-my-entry-rows");
