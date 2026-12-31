// 「人気と実際の勝ち数」の計算（src/pure/racerPopularityRecord.js）の確率の出し方・数えないレースと艇・選手ごとの足し方を守る。
// 外部接続なし。オッズは作り物
import { test } from "node:test";
import assert from "node:assert/strict";
import { POPULARITY_GAMMA, racePopularityRecord, sumByRacer } from "../../src/pure/racerPopularityRecord.js";

const keys = () => {
  const out = [];
  for (let a = 1; a <= 6; a++)
    for (let b = 1; b <= 6; b++)
      for (let c = 1; c <= 6; c++) if (a !== b && a !== c && b !== c) out.push(`${a}-${b}-${c}`);
  return out;
};
const flat = Object.fromEntries(keys().map((k) => [k, 100]));
const result = { rank1: 1, rank2: 2, rank3: 3, race_status: "normal" };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const total = (boats, key) => boats.reduce((s, b) => s + b[key], 0);

test("全組が同じオッズなら、1着は1/6・3着内は1/2", () => {
  const { boats } = racePopularityRecord({ trifecta: flat, result });
  assert.equal(boats.length, 6);
  for (const b of boats) {
    close(b.winExp, 1 / 6);
    close(b.top3Exp, 1 / 2);
  }
  assert.deepEqual(boats.map((b) => b.win), [1, 0, 0, 0, 0, 0]);
  assert.deepEqual(boats.map((b) => b.top3), [1, 1, 1, 0, 0, 0]);
});

test("オッズの逆数にべき乗の係数を掛けてから合計1にそろえる", () => {
  const trifecta = { ...flat, "1-2-3": 2 };
  const { boats } = racePopularityRecord({ trifecta, result });
  const heavy = 0.5 ** POPULARITY_GAMMA;
  const light = 0.01 ** POPULARITY_GAMMA;
  close(boats[0].winExp, (heavy + 19 * light) / (heavy + 119 * light));
  close(total(boats, "winExp"), 1);
  close(total(boats, "top3Exp"), 3);
});

test("返還・欠場の艇は走に数えず、残りの艇で確率を合わせ直す", () => {
  const { boats } = racePopularityRecord({ trifecta: flat, result, excludedBoats: [6] });
  assert.deepEqual(boats.map((b) => b.boat), [1, 2, 3, 4, 5]);
  for (const b of boats) {
    close(b.winExp, 1 / 5);
    close(b.top3Exp, 3 / 5);
  }
});

test("返還艇が2・3着の欄に残るレースは数え、その艇だけ外す", () => {
  const { boats } = racePopularityRecord({ trifecta: flat, result, excludedBoats: [3] });
  assert.deepEqual(boats.map((b) => b.boat), [1, 2, 4, 5, 6]);
  assert.deepEqual(boats.map((b) => b.top3), [1, 1, 0, 0, 0]);
});

test("着に数えない艇は、走に数えるが実際の数に入れない", () => {
  const { boats } = racePopularityRecord({ trifecta: flat, result, unplacedBoats: [3] });
  assert.equal(boats.length, 6);
  assert.deepEqual(boats.map((b) => b.top3), [1, 1, 0, 0, 0, 0]);
});

test("票の無い組は確率0", () => {
  const trifecta = Object.fromEntries(keys().map((k) => [k, k.startsWith("6-") ? 0 : 100]));
  const { boats } = racePopularityRecord({ trifecta, result });
  assert.equal(boats[5].winExp, 0);
  close(total(boats, "winExp"), 1);
});

test("数えないレース: 結果なし・中止・不成立・120通りそろわない・残り3艇・返還艇が1着の欄", () => {
  const skip = (args) => racePopularityRecord({ trifecta: flat, result, ...args }).skip;
  const missing = { ...flat };
  delete missing["6-5-4"];
  assert.equal(skip({ result: null }), "no_result");
  assert.equal(skip({ result: { ...result, rank1: null } }), "no_result");
  assert.equal(skip({ result: { ...result, is_cancelled: true } }), "no_race");
  assert.equal(skip({ result: { ...result, race_status: "no_race" } }), "no_race");
  assert.equal(skip({ trifecta: null }), "no_odds");
  assert.equal(skip({ trifecta: missing }), "no_odds");
  assert.equal(skip({ excludedBoats: [4, 5, 6] }), "few_boats");
  assert.equal(skip({ excludedBoats: [1] }), "refunded_winner");
});

test("選手ごとに走・実際の数・確率の合計を足す", () => {
  const sums = sumByRacer([
    { racerId: 1000, win: 1, top3: 1, winExp: 0.5, top3Exp: 0.8 },
    { racerId: 1000, win: 0, top3: 1, winExp: 0.25, top3Exp: 0.6 },
    { racerId: 2000, win: 0, top3: 0, winExp: 0.1, top3Exp: 0.3 },
  ]);
  assert.equal(sums.size, 2);
  const a = sums.get(1000);
  assert.deepEqual([a.runs, a.wins, a.top3], [2, 1, 2]);
  close(a.winExp, 0.75);
  close(a.top3Exp, 1.4);
});
