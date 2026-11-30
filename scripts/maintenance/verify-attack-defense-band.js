#!/usr/bin/env node
/**
 * 超展開データの帯（attackDefenseBand）の回数が、同じ艇の表のセル（attackDefenseColumn）の回数と同じであることを固定する。DB接続は不要。
 *
 * G4 T-28 案B（6艇の帯、オーナー 2026-11-30 承認）の材料。帯と畳んだ表が別の数字を出さないようにする。
 *   1. 1号艇は kind=defense。逃げは表の逃げ、負けの区間は表の守りの行と同じ回数（和が合う入力で）
 *   2. 2〜6号艇は kind=attack。区間は表の攻めの行と同じ回数（和が合う入力で）
 *   3. 出走0は none、全枠の1着が2未満と全国の既定の分布は few（区間なし。全国の配りを選手の回数にしない）、2〜4は reference
 *   4. 区間の和は1着数（1号艇は負け数）とぴったり同じ（最大剰余法）。割合が無ければ unsplit の1区間
 */
import assert from "node:assert/strict";
import {
  BAND_KEYS,
  attackDefenseBand,
  attackDefenseColumn,
} from "../../src/utils/attackDefenseCells.js";
import { getDefaultDistribution } from "../lib/winningTechniques.js";

const stat = (boatNumber, counts, attack, defense = {}) => ({
  boatNumber,
  wakuRaceCounts: counts,
  attackDistribution: attack,
  defenseDistribution: defense,
});
const countOf = (cell) =>
  Number(String(typeof cell === "string" ? cell : cell.value).split("/")[0]);

const boat1 = stat(
  1,
  { 1: { total: 40, wins: 22 } },
  { 1: { nige: 0.9, nuki: 0.1 } },
  { 1: { sashi: 0.5, makuri: 0.3, makurizashi: 0.15, nuki: 0.05 } },
);
const boat3 = stat(
  3,
  { 3: { total: 30, wins: 7 } },
  { 3: { makuri: 0.5, sashi: 0.2, makurizashi: 0.2, nuki: 0.1 } },
);

// 1. 1号艇
{
  const band = attackDefenseBand(boat1);
  const col = attackDefenseColumn(boat1);
  assert.equal(band.kind, "defense");
  assert.equal(band.nige, countOf(col.cells.nige), "逃げは表と同じ");
  assert.equal(band.otherWins, band.wins - band.nige, "逃げ以外の1着");
  assert.deepEqual(
    band.segments.map((s) => s.key),
    BAND_KEYS,
    "区間は公式の順",
  );
  for (const s of band.segments)
    assert.equal(s.count, countOf(col.cells[s.key]), `1号艇の ${s.key}`);
}

// 2. 2〜6号艇
{
  const band = attackDefenseBand(boat3);
  const col = attackDefenseColumn(boat3);
  assert.equal(band.kind, "attack");
  assert.equal(band.nige, undefined, "2〜6号艇に逃げの区間は無い");
  for (const s of band.segments)
    assert.equal(s.count, countOf(col.cells[s.key]), `3号艇の ${s.key}`);
}

// 3. 出走なし・1着が少ない・参考
assert.equal(attackDefenseBand(stat(2, {}, {})).kind, "none");
const few = attackDefenseBand(stat(4, { 4: { total: 9, wins: 1 } }, {}));
assert.equal(few.kind, "few");
assert.deepEqual(few.segments, [], "few は区間を出さない");
const ref = attackDefenseBand(
  stat(5, { 5: { total: 12, wins: 3 } }, { 5: { makuri: 1 } }),
);
assert.equal(ref.kind, "attack");
// 集計（aggregate-racer-stats.js）が全期間の1着5未満で差し替える既定の分布を、コースごとに組み立てる
const defaultDist = Object.fromEntries(
  [1, 2, 3, 4, 5, 6].map((c) => [c, { ...getDefaultDistribution(c) }]),
);
const byDefault = attackDefenseBand(
  stat(3, { 3: { total: 20, wins: 3 } }, defaultDist),
);
assert.equal(byDefault.kind, "few", "全国の既定の分布は内訳を出さない");
assert.deepEqual(byDefault.segments, []);
assert.equal(ref.reference, true, "1着2〜4は参考");
assert.equal(attackDefenseBand(boat3).reference, false, "1着5以上は参考でない");

// 4. 区間の和は元（1着数・負け数）とぴったり同じ（最大剰余法。余りが同じなら BAND_KEYS の順）
{
  const sum = (b) => b.segments.reduce((a, s) => a + s.count, 0);
  const counts = (b) => b.segments.map((s) => s.count);
  // 1着1回で、どの決まり手も50%未満（区間ごとに丸めると全部0）
  const one = attackDefenseBand(
    stat(
      6,
      { 6: { total: 90, wins: 1 }, 1: { total: 4, wins: 4 } },
      { 6: { makuri: 0.4, sashi: 0.3, makurizashi: 0.2, nuki: 0.1 } },
    ),
  );
  assert.deepEqual(counts(one), [0, 1, 0, 0], "1回は割合の最も大きいまくりへ");
  // 1着5回で3つが1/3ずつ（区間ごとに丸めると2・2・2で6になる）
  const third = 1 / 3;
  const five = attackDefenseBand(
    stat(
      2,
      { 2: { total: 40, wins: 5 } },
      { 2: { sashi: third, makuri: third, makurizashi: third } },
    ),
  );
  assert.equal(sum(five), 5, "和は1着数を超えない");
  assert.deepEqual(counts(five), [2, 2, 1, 0], "余りが同じなら公式の順に配る");
  // 1号艇の負け15、0.3・0.3・0.3・0.1（区間ごとに丸めると5・5・5・2で17になる）
  const b1 = attackDefenseBand(
    stat(
      1,
      { 1: { total: 25, wins: 10 } },
      { 1: { nige: 1 } },
      { 1: { sashi: 0.3, makuri: 0.3, makurizashi: 0.3, nuki: 0.1 } },
    ),
  );
  assert.equal(sum(b1), 15, "負けの区間の和は負け数");
  assert.equal(sum(attackDefenseBand(boat3)), 7, "2〜6号艇の和は1着数");
  assert.deepEqual(
    attackDefenseBand(
      stat(4, { 4: { total: 20, wins: 3 }, 1: { total: 5, wins: 5 } }, {}),
    ).segments,
    [{ key: "unsplit", count: 3 }],
    "割合が無ければ内訳不明の1区間",
  );
}

console.log("verify-attack-defense-band: OK");
