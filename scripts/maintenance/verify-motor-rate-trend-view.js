// モーター調子の率の推移の図（案A、オーナー 2026-12-01）: 点は節ごとに1つ、縦軸は値の幅＋余白を10か20の倍数で切る、節が多いときは丸を間引く
import assert from "node:assert/strict";
import { dotIndexes, meetPoints, rateAxis } from "../../src/pure/motorRateTrendView.js";

const row = (date, a, b) => ({ date, motor_2rate: a, motor_3rate: b });
const rows = [row("10-01", 40, 60), row("10-02", 40, 60), row("10-05", 42, 60), row("10-06", 42, 60), row("10-09", 42, 61)];
// 値が前の日と同じ日を落とす（どちらかの指標が変われば残す）。先頭は残す
assert.deepEqual(meetPoints(rows, ["motor_2rate", "motor_3rate"]).map((r) => r.date), ["10-01", "10-05", "10-09"]);
assert.deepEqual(meetPoints([], ["motor_2rate"]), []);

// 縦軸: 12〜72 は余白を足して 9〜75 → 幅が50を超えるので20刻み、0〜80
assert.deepEqual(rateAxis([12, 46, 72]), { lo: 0, hi: 80, ticks: [0, 20, 40, 60, 80] });
// 45〜72 は 42〜75 → 10刻み、40〜80（下端に値が付かない）
assert.deepEqual(rateAxis([45, 72]), { lo: 40, hi: 80, ticks: [40, 50, 60, 70, 80] });
// 全部 0 でも幅を持つ（0〜10）。100 は越えない
assert.deepEqual(rateAxis([0, 0]), { lo: 0, hi: 10, ticks: [0, 10] });
assert.equal(rateAxis([98, 100]).hi, 100);

// 丸の間引き: 間が12未満の丸は落とす。最後は必ず打つ
assert.deepEqual([...dotIndexes([0, 5, 12, 20, 30, 33], 12)], [0, 2, 4, 5]);
assert.deepEqual([...dotIndexes([0, 20, 40], 12)], [0, 1, 2]);
console.log("verify-motor-rate-trend-view: OK");
