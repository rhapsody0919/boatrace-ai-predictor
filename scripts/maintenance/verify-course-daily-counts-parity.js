// 233 の枠なり率（verify-course-daily-counts.js の「枠なり率」の試験）と画面の選手の値の数え方が同じ式であることを固定する。
// 画面側の関数 computeWakuNariRate に、同じ2レース（前付けの1レースと枠なりの1レース、不成立は含めない）の走を渡し、
// DB の試験が期待する 10/12 になることを確かめる。外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeWakuNariRate } from "../../src/pure/courseGridStats.js";

test("233: computeWakuNariRate は同じ12走で 10/12 を返す（DB の試験の期待と同じ）", () => {
  const records = [];
  for (const courses of [
    [2, 1, 3, 4, 5, 6],
    [1, 2, 3, 4, 5, 6],
  ]) {
    courses.forEach((actualCourse, i) =>
      records.push({ boatNumber: i + 1, actualCourse }),
    );
  }
  const r = computeWakuNariRate(records);
  assert.equal(r.n, 12);
  assert.ok(Math.abs(r.rate - (10 / 12) * 100) < 1e-9);
});
