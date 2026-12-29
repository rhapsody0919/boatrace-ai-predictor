/**
 * verify-theory-card-flying-note.js - TC-T4（F持ち）の率と母数が数えた結果と一致し、調べていない「スタートを控える」を言い切らない（BOA-1814）
 *
 * 実行: node scripts/maintenance/verify-theory-card-flying-note.js
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { theoryCard } from "../../src/utils/assistTheory.js";

const data = JSON.parse(
  readFileSync(
    new URL("../../data/analysis/theory-cards/flying.json", import.meta.url),
  ),
);
const card = theoryCard("TC-T4", {});
assert.ok(card.meas, "TC-T4: 過去の数字が無い");
assert.doesNotMatch(
  card.likely,
  /控え/,
  "TC-T4: 調べていないことを言い切っている",
);
const cell = (boat, held) => {
  const row = data.rows.find((r) => r[0] === boat && r[1] === held);
  const [, , n, win] = row;
  return `${((100 * win) / n).toFixed(1)}%（${n.toLocaleString("ja-JP")}レース中）`;
};
for (const boat of [1, 2, 3]) {
  assert.equal(
    card.meas.notes[boat - 1],
    `${boat}号艇がF持ち: ${boat + 1}〜6号艇の1着${cell(boat, true)}。F持ちでないとき${cell(boat, false)}。`,
  );
}
// 数えていない 4〜6号艇では「今日当てはまる」にしない
const racers = [1, 2, 3, 4, 5, 6].map((boat) => ({ boat, fCount: 1 }));
for (const boat of [1, 2, 3, 4, 5, 6]) {
  const { today } = theoryCard("TC-T4", { boat, racers });
  assert.equal(today.state, boat <= 3 ? "hit" : "pending", `${boat}号艇`);
}
console.log(
  "OK: TC-T4 の率と母数が flying.json と一致、4〜6号艇は当てはめない",
);
