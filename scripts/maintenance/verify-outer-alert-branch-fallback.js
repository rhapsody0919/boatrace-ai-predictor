#!/usr/bin/env node
/**
 * 5号艇・6号艇アラートの朝の入力（export.js の buildRaceInputs）が、支部を出走表（race_entries.branch）優先で、欠けたら選手の表（racer_profiles）で埋めることを守る。
 * 朝 07:40 はほとんどのレースが出走表の取得（発走60分前）の前で支部が空になり、home が翌日の組み直しと食い違った（2026-12-11 の 07:40 の回で埋まり 0.6%）。
 * DB・ネットワークは使わない。
 */
import assert from "node:assert/strict";
import { buildRaceInputs } from "../ml/outer_alert/export.js";

const RID = "2026-12-11-01-01";
const raceRows = [{ race_id: RID, venue_code: 1, race_number: 1, race_grade: "ippan", series_day: 1, stage_raw: null, field_gender: null }];
const entry = (boat, racer, branch) => ({ race_id: RID, boat_number: boat, racer_id: racer, grade: "B1", win_rate: 5, local_win_rate: 5, motor_2rate: 30, age: 30, branch });
const input = (entries, branchById) => ({ raceRows, entries, deadlines: new Map(), seriesDayByVenue: new Map(), ...(branchById ? { branchById } : {}) });
const branches = (races) => races[0].boats.map((b) => b.branch);

const profiles = new Map([[4001, "群馬"], [4002, "東京"], [4003, "福岡"]]);

// 出走表に支部があればそれを使う（選手の表と違っても出走表。当日の所属）
assert.deepEqual(branches(buildRaceInputs(input([entry(1, 4001, "埼玉")], profiles))), ["埼玉"], "出走表の支部を優先");
// 出走表が null・空の文字なら選手の表で埋める
assert.deepEqual(branches(buildRaceInputs(input([entry(1, 4002, null), entry(2, 4003, "")], profiles))), ["東京", "福岡"], "欠けは選手の表で埋める");
// どちらにも無ければ null（predict.py で home が NaN）
assert.deepEqual(branches(buildRaceInputs(input([entry(1, 4999, null)], profiles))), [null], "どちらにも無ければ null");
// branchById を渡さない呼び方（従来）は出走表だけ
assert.deepEqual(branches(buildRaceInputs(input([entry(1, 4002, null)]))), [null], "選手の表が無ければ出走表だけ");

console.log("verify-outer-alert-branch-fallback: OK");
