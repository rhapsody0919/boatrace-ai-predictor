/**
 * guards: /my の会場の部品「今節の得点率と勝負駆け」が、節の無い日・開幕前・取得前を取り違えず出し分けること（venueMeetView）
 */
import assert from "node:assert/strict";
import { venueMeetView, AFTER_PRELIM_STATES } from "../../src/pure/myVenueMeetView.js";

const meet = { start_date: "2026-12-18", end_date: "2026-12-23" };

assert.equal(venueMeetView(undefined, null), "loading", "節の取得前は読み込み中");
assert.equal(venueMeetView(null, null), "noMeet", "今日その会場に節が無い");
assert.equal(venueMeetView(null, { state: "prelim" }), "noMeet", "節が無ければ page があっても出さない");
assert.equal(venueMeetView(meet, null), "loading", "節があり中身の取得前");
assert.equal(venueMeetView(meet, { state: "outOfScope" }), "outOfScope", "一般戦・G3 は開幕前と言わない");
for (const state of ["preOpen", "notFound"]) {
  assert.equal(venueMeetView(meet, { state }), "notOpen", `${state} は案内の1行`);
}
for (const state of ["prelim", "prelimFinalDay", "prelimDone", "semifinalDay", "finalDay", "finished"]) {
  assert.equal(venueMeetView(meet, { state }), "body", `${state} は節ページと同じ本体`);
}
assert.ok(AFTER_PRELIM_STATES.includes("finalDay") && !AFTER_PRELIM_STATES.includes("prelimFinalDay"), "予選最終日は勝ち上がりを先にしない");
console.log("verify-my-venue-meet-view: OK");
