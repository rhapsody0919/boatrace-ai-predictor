/**
 * verify-theory-card-flying-note.js - TC-T4（F持ち）の率と母数が数えた結果と一致し、調べていない「スタートを控える」を言い切らない（BOA-1814）
 *
 * 実行: node scripts/maintenance/verify-theory-card-flying-note.js
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GLOSSARY } from "../../src/data/thinkingAssistCopy.js";
import { theoryCard } from "../../src/utils/assistTheory.js";

const data = JSON.parse(
  readFileSync(
    new URL("../../data/analysis/theory-cards/flying.json", import.meta.url),
  ),
);
const card = theoryCard("TC-T4", {});
assert.ok(card.meas, "TC-T4: 過去の数字が無い");
// 下で照らす数字の向きと同じ言い方のまま（「低かった」や買い方の勧めに変われば落ちる）
assert.equal(
  card.likely,
  "過去のレースでは、1〜3号艇がF持ちの時の方が、その艇より外の艇が1着の割合が高かった",
);
// 調べていない「スタートを控える」を、用語の「?」にも、数えた結果の説明にも書かない
assert.doesNotMatch(JSON.stringify(GLOSSARY.F), /控え/, "用語の F");
assert.doesNotMatch(JSON.stringify(data), /控え/, "flying.json");
// 行は 1〜3号艇 × F持ちでない・F持ちの6行だけ。余分な行・欠けた行・壊れた行があれば落とす
assert.deepEqual(data.fields, ["boat", "holdsF", "n", "outerWin"]);
assert.deepEqual(
  data.rows.map(([boat, held]) => `${boat}:${held}`),
  ["1:false", "1:true", "2:false", "2:true", "3:false", "3:true"],
  "flying.json の行の数・並びが違う",
);
for (const row of data.rows) {
  const [boat, , n, win] = row;
  assert.equal(row.length, 4, `${boat}号艇の行の列が違う`);
  assert.ok(
    Number.isInteger(n) && Number.isInteger(win) && win > 0 && win < n,
    `${boat}号艇の行の数がおかしい: ${row}`,
  );
}
// どの艇も F持ちの有無を足すと全レース
const { races } = data.racesWithFlyingInBoats1to3;
for (const boat of [1, 2, 3]) {
  const [no, yes] = data.rows.filter((r) => r[0] === boat);
  assert.equal(no[2] + yes[2], races, `${boat}号艇の合計が全レースと違う`);
  // 本文の「F持ちの時の方が割合が高かった」が数字と合う
  assert.ok(yes[3] / yes[2] > no[3] / no[2], `${boat}号艇で割合が高くない`);
}
// 画面の期間が、数えた期間と同じ
const ja = (d, day) => {
  const [y, m, dd] = d.split("-").map(Number);
  return `${y}年${m}月${day ? `${dd}日` : ""}`;
};
const [from, to] = data.period.split("〜");
assert.ok(
  card.meas.notes.at(-1).includes(`${ja(from)}〜${ja(to, true)}`),
  "TC-T4: 画面の期間が flying.json と違う",
);
const cell = (boat, held) => {
  const [, , n, win] = data.rows.find((r) => r[0] === boat && r[1] === held);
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
  if (boat > 3) assert.match(today.text, /4〜6号艇は未集計/, `${boat}号艇の文`);
}
console.log(
  "OK: TC-T4 の率と母数が flying.json と一致、4〜6号艇は当てはめない",
);
