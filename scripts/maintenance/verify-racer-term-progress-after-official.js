// 守るもの: 選手の推移の図の右端に足す「当サイト集計の半年」の選び方（termsAfterOfficial）。
// 公式の最後の期の次が今期なら今期だけ、公式が未取り込みの直前の半年があればその半年と今期、離れていれば足さない
import assert from "node:assert/strict";
import { termsAfterOfficial, termStartOf } from "../../src/pure/racerTermProgress.js";

const range = (a, b) => `${a}〜${b}`;
const O_OCT = range("2026/05/01", "2026/10/31"); // 2027年前期（算出 5/1〜10/31）
const O_APR = range("2025/11/01", "2026/04/30"); // 2026年後期

// 公式が直前の半年まで取り込み済み → 今期だけ
assert.deepEqual(termsAfterOfficial(O_OCT, "2026-12-23"), [{ start: "2026-11-01", current: true }]);
assert.deepEqual(termsAfterOfficial(O_APR, "2026-05-10"), [{ start: "2026-05-01", current: true }]);
// 公式がまだ直前の半年を取り込んでいない → その半年と今期
assert.deepEqual(termsAfterOfficial(O_APR, "2026-12-23"), [
  { start: "2026-05-01", current: false },
  { start: "2026-11-01", current: true },
]);
assert.deepEqual(termsAfterOfficial(O_OCT, "2027-01-05"), [{ start: "2026-11-01", current: true }]);
assert.deepEqual(termsAfterOfficial(range("2025/11/01", "2026/04/30"), "2027-01-05"), [
  { start: "2026-05-01", current: false },
  { start: "2026-11-01", current: true },
]);
// 離れている・形が違う → 足さない（間が抜けたまま隣に置かない）
assert.deepEqual(termsAfterOfficial(range("2025/05/01", "2025/10/31"), "2026-12-23"), []);
assert.deepEqual(termsAfterOfficial(undefined, "2026-12-23"), []);
assert.deepEqual(termsAfterOfficial("", "2026-12-23"), []);
// 期の区切りは 5/1・11/1（今期の始まりと同じ）
assert.equal(termStartOf("2026-04-30"), "2025-11-01");
assert.equal(termStartOf("2026-05-01"), "2026-05-01");
assert.equal(termStartOf("2026-10-31"), "2026-05-01");
assert.equal(termStartOf("2026-11-01"), "2026-11-01");
console.log("verify-racer-term-progress-after-official: OK");
