#!/usr/bin/env node
/**
 * 選手ページの「集計中の期」（src/pure/racerTermProgress.js）が、racer_term_stats の件数から公式と同じ計算（BOA-1193）で勝率・2連対率・F・L を出すこと。
 *
 * 1. 一般戦の着だけ: 着順点 10・8・6・4・2・1 の平均（後藤浩 3497 の 2026/11/1〜 の15走 = 72点 → 4.80、2連対率 33.3%）
 * 2. グレード別の着順点と優勝戦の加点は careerFinishPoints と同じ（SG 優勝戦の1着は13点）
 * 3. F・L1・K1・S1・S2 は出走に数えて0点、L0・K0・S0 は出走に数えない。F・L（L1）の本数を返す
 * 4. グレードの分からない走があれば勝率は出さない（走数・2連対率は出す）。出走0は null
 * 5. 集計中の期の始まりは 5/1・11/1（4/30 は前年の 11/1、10/31 は 5/1）
 * 6. kb と main の層の行を足す（11/1〜12/2 は kb、12/3〜は main の期がある）
 * 7. 2連対率は公式と同じく小数第2位以下を切り捨て
 */
import assert from "node:assert/strict";
import { termProgress, termStartOf } from "../../src/pure/racerTermProgress.js";
import { careerFinishPoints } from "../../src/pure/racerCareerStats.js";

const r = (extra) => ({ race_grade: "ippan", is_final: false, ...extra });
let failures = 0;
const check = (name, fn) => {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name}\n     ${error.message}`);
  }
};

check("1. 一般戦の着だけ（3497 の 11/1〜 の15走）", () => {
  const s = termProgress([r({ p1: 2, p2: 3, p3: 1, p4: 4, p5: 1, p6: 4 })]);
  assert.deepEqual(
    [s.starts, s.first, s.second, s.winRate, s.top2Rate, s.f, s.l, s.gradeUnknown],
    [15, 2, 3, 4.8, 33.3, 0, 0, false],
  );
});

check("2. グレード別の着順点と優勝戦の加点", () => {
  assert.equal(careerFinishPoints("SG", true, "01"), 13);
  const s = termProgress([r({ race_grade: "SG", is_final: true, p1: 1 }), r({ race_grade: "G1", p6: 1 })]);
  assert.equal(s.winRate, 7.5); // (13 + 2) / 2
});

check("3. 事故の出走は0点で数え、責任外は数えない", () => {
  const s = termProgress([r({ p1: 1, f: 1, l1: 1, l0: 2, k0: 1, k1: 1, s0: 1, s1: 1, s2: 1 })]);
  assert.equal(s.starts, 6); // 01・F・L1・K1・S1・S2 の6走。L0×2・K0・S0 は数えない
  assert.equal(s.winRate, 1.67); // 10 / 6 = 1.666… → 1.67
  assert.equal(s.f, 1);
  assert.equal(s.l, 1);
});

check("4. グレード不明は勝率を出さず、出走0は null", () => {
  const s = termProgress([r({ p1: 1 }), r({ race_grade: "unknown", p2: 1 })]);
  assert.equal(s.winRate, null);
  assert.equal(s.gradeUnknown, true);
  assert.equal(s.starts, 2);
  assert.equal(s.top2Rate, 100);
  const empty = termProgress([]);
  assert.deepEqual([empty.starts, empty.winRate, empty.top2Rate], [0, null, null]);
});

check("5. 集計中の期の始まり", () => {
  assert.equal(termStartOf("2026-12-02"), "2026-11-01");
  assert.equal(termStartOf("2026-11-01"), "2026-11-01");
  assert.equal(termStartOf("2026-10-31"), "2026-05-01");
  assert.equal(termStartOf("2026-05-01"), "2026-05-01");
  assert.equal(termStartOf("2026-04-30"), "2025-11-01");
  assert.equal(termStartOf("2027-01-05"), "2026-11-01");
  assert.throws(() => termStartOf("2026/12/02"), /YYYY-MM-DD/);
});

check("7. 2連対率は小数第2位以下を切り捨て（公式と同じ）", () => {
  assert.equal(termProgress([r({ p1: 4, p2: 6, p6: 56 })]).top2Rate, 15.1); // 10/66 = 15.15…
  assert.equal(termProgress([r({ p1: 2, p2: 4, p6: 19 })]).top2Rate, 24); // 6/25 = 24.0
  assert.equal(termProgress([r({ p1: 2, p2: 5, p6: 24 })]).top2Rate, 22.5); // 7/31 = 22.58…
});

check("6. 層の行を足す", () => {
  const s = termProgress([r({ p1: 1 }), r({ p2: 1 })]);
  assert.deepEqual([s.starts, s.winRate], [2, 9]);
});

if (failures > 0) {
  console.error(`\n${failures} 件の失敗`);
  process.exit(1);
}
console.log("\n✅ 集計中の期の勝率・2連対率・F・L は公式と同じ計算");
