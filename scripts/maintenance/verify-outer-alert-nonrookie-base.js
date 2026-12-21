// 5・6号艇アラートの前日の要約の boats に足す新人を除いた普段の率の母数（all_nonrookie_n・all_nonrookie_top3）が、boats と同じレースを除き、その日に新人の艇だけを外し、既存のキーと画面の読み手を壊さないこと
// - 新人の線は rookieDayOf と同じ isRookieOn（登番 > 5069・最初の走から730日以内・初出の日は0日・最初の走が無ければその日が初出）
// - 選手の分からない艇は新人でないとして数える
// 外部接続なし
import assert from "node:assert/strict";
import { isRookieOn, rookieDayOf, summarizeDay, withNonrookieBase } from "../daily/generate-rookie-daily.js";
import { summarizeRecent } from "../../src/pure/outerAlert.js";

const day = "2026-12-09";
const first = new Map([[5100, "2025-06-01"], [5200, "2024-12-09"], [5300, "2024-12-08"]]);
assert.equal(isRookieOn(5100, first, day), true);
assert.equal(isRookieOn(5200, first, day), true, "730日目は新人");
assert.equal(isRookieOn(5300, first, day), false, "731日目は新人でない");
assert.equal(isRookieOn(5400, first, day), true, "最初の走が無ければその日が初出");
assert.equal(isRookieOn(5069, first, day), false, "登番の線そのものは新人でない");
assert.equal(isRookieOn(undefined, first, day), false);

const ids = (b5, b6) => [4001, 4002, 4003, 4004, b5, b6];
const f = (race_id, finish_order, racer_ids, extra = {}) => ({ race_id, has_result: true, finish_order, refund_boats: null, racer_ids, ...extra });
const facts = [
  f("2026-12-09-01-01", [5, 1, 2, 3, 4, 6], ids(5100, 4006)), // 5 は新人で1着、6 は普段
  f("2026-12-09-01-02", [1, 6, 2, 3, 4, 5], ids(4005, 5300)), // 6 は新人を抜けた選手で2着
  f("2026-12-09-01-03", [1, 2, 3, 4, 5, 6], ids(4005, 4006), { refund_boats: [4] }), // 返還で除く
  f("2026-12-09-01-04", [6, 2, 5, 1, 3, 4], ids(4005, 5400)), // 5 は3着、6 は初出の新人で1着
  f("2026-12-09-01-05", [1, 2, 3, 4, 5, 6], [4001, 4002, 4003, 4004]), // 選手の分からない 5・6 は数える
];
const { boats } = summarizeDay({ facts, predictions: [] });
const out = withNonrookieBase(boats, facts, first, day);
assert.deepEqual(out["5"], { ...boats["5"], all_nonrookie_n: 3, all_nonrookie_top3: 1 });
assert.deepEqual(out["6"], { ...boats["6"], all_nonrookie_n: 3, all_nonrookie_top3: 1 });
assert.deepEqual(Object.keys(out).sort(), ["5", "6"]);
assert.equal(boats["5"].all_nonrookie_n, undefined, "元の boats を書き換えない");
assert.deepEqual(rookieDayOf(facts, first, day), { n: 2, top3: 2 }, "rookieDayOf の線も同じ");

// 新しいキーがあってもなくても画面の直近の要約は同じ
const row = (race_date, b) => ({ race_date, boats: b });
const old = [row("2026-12-08", boats), row("2026-12-09", boats)];
assert.deepEqual(summarizeRecent([row("2026-12-08", boats), row("2026-12-09", out)]), summarizeRecent(old));

console.log("✅ verify-outer-alert-nonrookie-base: 新人を除いた普段の率の母数を足す");
