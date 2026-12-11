// 今節の前検の「N人中n位」は、順位が N（今節の選手の数）を超えるとき N を出さず順位だけにすること（「50人中52位」を出さない）
import assert from "node:assert/strict";
import { pretestTotalOf } from "../../src/pure/pretestRankOf.js";

const cases = [
  [[5, 48], 48, "順位が母数以内なら母数を添える"],
  [[48, 48], 48, "最下位（順位＝母数）も添える"],
  [[52, 50], null, "初日の朝など、順位が母数を超えるときは添えない"],
  [[5, null], null, "母数が無ければ添えない"],
  [[5, 0], null, "母数0は添えない"],
  [[null, 48], null, "順位が無ければ添えない"],
  [[0, 48], null, "順位0は添えない"],
  [["5", 48], 48, "DB から文字で来た順位も数として読む"],
];
for (const [[rank, total], want, label] of cases) {
  assert.equal(pretestTotalOf(rank, total), want, label);
}
console.log(`OK: verify-pretest-rank-of（${cases.length}件）`);
