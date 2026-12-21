#!/usr/bin/env node
/**
 * トップと /today の「外枠が絡みやすいレース」「今日走る新人」が、朝の予想の前の0件を「アラートなし・新人なし」と偽らず、全締切の後も空にならない面に分かれることを守る（src/pure/outerAlertPhase.js）。
 * DB・ネットワークは使わない（純粋関数を直に呼ぶ）。
 *
 * 確かめること:
 *   - 0件は、朝の予想（JST 07:40・08:10 の cron）の前（09:00 より前）なら notReady、後なら none。0:00 も notReady
 *   - 件数があれば時刻に依らず、締切前がある間は upcoming、全部の締切の後は closed
 *   - nowHHMM が null（今日でない面）の0件は notReady にしない
 *   - 新人も同じ区切り（total が0）
 */
import assert from "node:assert/strict";
import { alertPhase, isBeforeReady, rookiePhase } from "../../src/pure/outerAlertPhase.js";

for (const [now, expected] of [["00:00", true], ["07:59", true], ["08:59", true], ["09:00", false], ["12:00", false], [null, false]]) {
  assert.equal(isBeforeReady(now), expected, `isBeforeReady(${now})`);
}

const a = (count, openCount, nowHHMM) => alertPhase({ count, openCount, nowHHMM });
assert.equal(a(0, 0, "00:00"), "notReady");
assert.equal(a(0, 0, "03:34"), "notReady");
assert.equal(a(0, 0, "12:00"), "none");
assert.equal(a(0, 0, null), "none");
assert.equal(a(19, 5, "12:00"), "upcoming");
assert.equal(a(19, 0, "21:30"), "closed");
assert.equal(a(19, 0, "00:10"), "closed"); // 件数があれば時刻より事実を優先

const r = (total, openCount, nowHHMM) => rookiePhase({ total, openCount, nowHHMM });
assert.equal(r(0, 0, "00:30"), "notReady");
assert.equal(r(0, 0, "13:00"), "none");
assert.equal(r(6, 2, "13:00"), "upcoming");
assert.equal(r(6, 0, "21:30"), "closed");

console.log("verify-outer-alert-phase: OK");
