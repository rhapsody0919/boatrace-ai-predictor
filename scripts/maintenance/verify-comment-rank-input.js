// コメント順位（AI）の入力の組み立て（scripts/lib/commentRankInput.js）が、評価で使った振り方と同じ入力・対応を作り、記号の並べ替えでない出力を拒むことを守る。
// 期待の値は共通へ移す前の評価の台本（build-llm-input.js）の出力で、3,000 レースで一致を確かめてから固定した。外部接続なし。
import { test } from "node:test";
import assert from "node:assert/strict";
import { boatRanksOf, buildRaceInput, orderSchemaOf, userTextOf, validOrder } from "../lib/commentRankInput.js";

const boatsOf = (ns) => ns.map((b) => ({ boat: b, text: `t${b}` }));

test("6艇: 評価の台本と同じ並びと記号を振る（salt run1）", () => {
  const got = buildRaceInput("18_2026-12-10_5", "run1", boatsOf([1, 2, 3, 4, 5, 6]));
  assert.deepEqual(got.input.items.map((x) => `${x.label}:${x.text}`), ["F:t5", "A:t6", "D:t2", "E:t1", "C:t3", "B:t4"]);
  assert.deepEqual(got.map, { F: 5, A: 6, D: 2, E: 1, C: 3, B: 4 });
  assert.equal(got.input.key, "18_2026-12-10_5");
});

test("文のある艇が3つ: 記号は6つから3つだけ振る", () => {
  const got = buildRaceInput("10_2026-11-03_12", "run1", boatsOf([2, 4, 5]));
  assert.deepEqual(got.map, { E: 5, B: 2, C: 4 });
});

test("salt が違えば別の振り方、同じなら毎回同じ", () => {
  const a = buildRaceInput("18_2026-12-10_5", "run1", boatsOf([1, 2, 3, 4, 5, 6]));
  assert.deepEqual(buildRaceInput("18_2026-12-10_5", "run1", boatsOf([1, 2, 3, 4, 5, 6])), a);
  assert.notDeepEqual(buildRaceInput("18_2026-12-10_5", "run2", boatsOf([1, 2, 3, 4, 5, 6])).map, a.map);
});

test("文のある艇が2つ未満なら順位を付けない（null）", () => {
  assert.equal(buildRaceInput("18_2026-12-10_5", "run1", boatsOf([3])), null);
  assert.equal(buildRaceInput("18_2026-12-10_5", "run1", []), null);
});

test("入力は艇番・選手・場・日付を文に含めない（記号と文だけ）", () => {
  const got = buildRaceInput("18_2026-12-10_5", "run1", [{ boat: 1, text: "出足いい" }, { boat: 2, text: "伸びない" }]);
  assert.deepEqual(Object.keys(got.input.items[0]).sort(), ["label", "text"]);
  assert.match(userTextOf(got.input.items), /^[A-F]: .+\n[A-F]: .+$/);
});

test("出力の検め: 記号のちょうど並べ替えだけを通す", () => {
  assert.equal(validOrder(["B", "A"], ["A", "B"]), true);
  assert.equal(validOrder(["A", "A"], ["A", "B"]), false);
  assert.equal(validOrder(["A"], ["A", "B"]), false);
  assert.equal(validOrder(["A", "C"], ["A", "B"]), false);
  assert.equal(validOrder("AB", ["A", "B"]), false);
  const schema = JSON.parse(orderSchemaOf(["A", "B", "C"]));
  assert.deepEqual(schema.properties.order.items.enum, ["A", "B", "C"]);
  assert.equal(schema.properties.order.minItems, 3);
  assert.equal(schema.properties.order.maxItems, 3);
});

test("記号の順位を艇番の順位に直し、並べ替えでなければ throw", () => {
  assert.deepEqual(boatRanksOf(["C", "B", "E"], { E: 5, B: 2, C: 4 }), [
    { boat: 4, rank: 1 },
    { boat: 2, rank: 2 },
    { boat: 5, rank: 3 },
  ]);
  assert.throws(() => boatRanksOf(["C", "B"], { E: 5, B: 2, C: 4 }), /並べ替えでない/);
});
