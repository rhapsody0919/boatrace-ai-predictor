/**
 * verify-theory-card-past-numbers.js - セオリーカード TC-T1・T2・T3・T5 が過去の数字（件数つき）を出し、「準備中」に戻らない（BOA-1815）
 *
 * 期待値は data/analysis/theory-cards/results.json（2026-12-29 に測った値、scripts/analysis/theory-cards/by-*.sql）の写し。
 * 画面が使う theoryCard を呼んで見る。数え直して値を変えるときは、この試験も同じ PR で直す
 *
 * 実行: node scripts/maintenance/verify-theory-card-past-numbers.js
 */
import assert from "node:assert/strict";
import { theoryCard } from "../../src/utils/assistTheory.js";

/** カードの注記に、この順で入っている値と母数 */
const EXPECTED = {
  // 向かい風4m以上・2〜3m・1m以下か横風・追い風2〜3m・追い風4m以上
  "TC-T1": [
    ["16.7%", "50,778"],
    ["15.0%", "68,715"],
    ["12.9%", "181,494"],
    ["11.7%", "67,942"],
    ["13.0%", "50,442"],
  ],
  "TC-T2": [
    ["11.1%", "50,442"],
    ["10.5%", "67,942"],
    ["8.4%", "181,494"],
    ["7.9%", "68,715"],
    ["51.7%", "50,778"],
  ],
  // 満潮・干潮・それ以外
  "TC-T3": [
    ["56.2%", "15,811"],
    ["55.2%", "18,914"],
    ["55.3%", "178,485"],
  ],
  // チルト −0.5・0・+0.5・+1度以上のまくり、コース別の5・6着
  "TC-T5": [
    ["2.8%", "31,165"],
    ["3.2%", "45,990"],
    ["5.0%", "3,872"],
    ["7.7%", "1,112"],
    ["28.4%", "190"],
    ["52.0%", "421"],
  ],
};

for (const [id, pairs] of Object.entries(EXPECTED)) {
  const card = theoryCard(id, {});
  assert.ok(card.meas, `${id}: 過去レースの傾向が無い（「準備中」になる）`);
  const text = card.meas.notes.join("\n");
  let from = 0;
  for (const [rate, n] of pairs) {
    const at = text.indexOf(rate, from);
    assert.ok(at >= 0, `${id}: ${rate} が無い`);
    assert.ok(text.includes(n), `${id}: 母数 ${n} が無い`);
    from = at + rate.length;
  }
  assert.ok(/20\d\d年\d+月/.test(text), `${id}: 期間が無い`);
  assert.equal(card.prepNote, null, `${id}: 「まだ無い」の注が残っている`);
}

console.log(`OK: セオリーカード ${Object.keys(EXPECTED).length} 枚の過去の数字`);
