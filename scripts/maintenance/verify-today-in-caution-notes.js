#!/usr/bin/env node
/**
 * 朝の一覧の notes.inCaution（/today の全レースのイン崩れ注意度）を buildDayRow が写し、readInCautionNotes が版と形を検査することを守る。
 * DB・ネットワークは使わない（buildDayRow と src/pure/todayInCautionNotes.js を直に呼ぶ）。
 *
 * 確かめること:
 *   - 値のあるレースだけを race_id の順に写し、段・割合・件数・ラウンドは Map の値のまま（閾値をかけ直さない）
 *   - racesTotal は当日の全レース数、counted は写した数。through・basePct は Map の値
 *   - Map が空（予測より先に生成が走った日）でも落ちず、counted 0・through null
 *   - 読み手: キーが無い（過去日）・版が違うなら null。版が合うのに形が不正なら RangeError（「データなし」にしない）
 */
import assert from "node:assert/strict";
import { buildDayRow } from "../lib/morningDigestSummary.js";
import {
  IN_CAUTION_NOTES_VERSION,
  readInCautionNotes,
} from "../../src/pure/todayInCautionNotes.js";

const races = [
  { race_id: "2026-11-30-04-02", venue_code: 4, race_number: 2, start_time: "11:04:00" },
  { race_id: "2026-11-30-02-01", venue_code: 2, race_number: 1, start_time: "10:30:00" },
  { race_id: "2026-11-30-02-12", venue_code: 2, race_number: 12, start_time: "16:30:00" },
];
const ic = (pct, level, round = "other") => ({
  pct, n: 12000, level, round, through: "2026-11-29", basePct: 45,
});
const inCautionMap = new Map([
  ["2026-11-30-02-01", ic(61, "high")],
  ["2026-11-30-02-12", ic(34, "low", "yusho")],
]);

const base = {
  date: "2026-11-30",
  races,
  statRows: [],
  featured: null,
  sections: { nige: [], nigeTotal: 0, makuri: [], nigashi: [] },
  flying: [],
  returned: { rows: [], suppressed: [] },
  rows: [],
  volatilityMap: new Map(),
  courseWin: { status: "skipped", reason: "test" },
};

// 写す
const day = buildDayRow({ ...base, inCautionMap });
const notes = day.notes.inCaution;
assert.equal(notes.version, IN_CAUTION_NOTES_VERSION);
assert.equal(notes.racesTotal, 3);
assert.equal(notes.counted, 2);
assert.equal(notes.through, "2026-11-29");
assert.equal(notes.basePct, 45);
assert.deepEqual(notes.races, [
  { race_id: "2026-11-30-02-01", venue_code: 2, race_number: 1, start_time: "10:30:00", pct: 61, n: 12000, level: "high", round: "other" },
  { race_id: "2026-11-30-02-12", venue_code: 2, race_number: 12, start_time: "16:30:00", pct: 34, n: 12000, level: "low", round: "yusho" },
]);
// 段は保存した値のまま（34% でも level が mid なら mid）
const kept = buildDayRow({ ...base, inCautionMap: new Map([["2026-11-30-02-01", ic(34, "mid")]]) });
assert.equal(kept.notes.inCaution.races[0].level, "mid");

// 予測より先に走った日
const empty = buildDayRow({ ...base, inCautionMap: new Map() });
assert.deepEqual(
  { counted: empty.notes.inCaution.counted, through: empty.notes.inCaution.through, total: empty.notes.inCaution.racesTotal },
  { counted: 0, through: null, total: 3 },
);
// inCautionMap を渡さない呼び手（今までの呼び方）でも落ちない
assert.equal(buildDayRow(base).notes.inCaution.counted, 0);

// 読み手
const read = readInCautionNotes(JSON.parse(JSON.stringify(day.notes)));
assert.equal(read.counted, 2);
assert.ok(Object.isFrozen(read) && Object.isFrozen(read.races[0]));
assert.equal(readInCautionNotes({}), null);
assert.equal(readInCautionNotes(null), null);
assert.equal(readInCautionNotes({ inCaution: { ...notes, version: 99 } }), null);
const broken = [
  { ...notes, counted: 5 },
  { ...notes, races: [{ ...notes.races[0], level: "big" }, notes.races[1]] },
  { ...notes, races: [{ ...notes.races[0], pct: 61.5 }, notes.races[1]] },
  { ...notes, races: [{ ...notes.races[0], n: null }, notes.races[1]] },
  { ...notes, through: "11/29" },
  { ...notes, races: "x" },
];
for (const b of broken) assert.throws(() => readInCautionNotes({ inCaution: b }), RangeError);

console.log("verify-today-in-caution-notes: OK");
