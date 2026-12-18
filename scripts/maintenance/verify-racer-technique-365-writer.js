// 選手×コースの決まり手の日次（update-racer-course-technique-stats.js）が、直近365日の4列（マイグレーション 238）の壊れた値を DB に投げる前に止めることを守る
//   - 列が無い（関数が古い）・負・整数でない・runs を超える・決まり手の合計が runs_365 を超える → 問題を返す
//   - 正しい行・走が0の行は問題なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { racer365Problems } from "../daily/update-racer-course-technique-stats.js";

const ok = { runs: 100, runs_365: 60, makuri_365: 3, makurizashi_365: 2, sashi_365: 1 };
const check = (over) => racer365Problems({ ...ok, ...over }, "選手1 3コース");

test("正しい行と走が0の行は問題なし", () => {
  assert.deepEqual(check({}), []);
  assert.deepEqual(check({ runs_365: 0, makuri_365: 0, makurizashi_365: 0, sashi_365: 0 }), []);
  assert.deepEqual(check({ runs_365: 100, makuri_365: 50, makurizashi_365: 30, sashi_365: 20 }), []);
});

test("列が無い（古い関数）・負・整数でない・null は止める", () => {
  assert.equal(check({ runs_365: undefined }).length, 1);
  assert.equal(check({ makuri_365: -1 }).length, 1);
  assert.equal(check({ sashi_365: 1.5 }).length, 1);
  assert.equal(check({ makurizashi_365: null }).length, 1);
});

test("runs を超える・決まり手の合計が runs_365 を超えるものは止める", () => {
  assert.equal(check({ runs_365: 101 }).length, 1);
  assert.equal(check({ makuri_365: 40, makurizashi_365: 20, sashi_365: 10 }).length, 1);
  assert.equal(check({ runs_365: 6, makuri_365: 3, makurizashi_365: 2, sashi_365: 1 }).length, 0);
});
