/**
 * verify-race-hint-pick.js - 龍神ヒントの候補の選び方: ①の本人と会場を見出しにしない・目立つ物が無ければ①の1行・入れ替え直後のモーターを使わない（BOA-1814）
 *
 * 小さい集計を作って src/pure/raceHintPick.js を呼んで見る。
 */
import assert from "node:assert/strict";
import { flyingRuns, pickRaceHints } from "../../src/pure/raceHintPick.js";

const m = {
  one: 30,
  lane: 88,
  F: 220,
  venue: 134,
  wind: 140,
  motor1: 107,
  motorK: 81,
  front: 44,
};
const terms = { from: "2025-05-01", to: "2026-10-31" };
const data = (cells) => ({ cells: { meta: { m, terms }, cells } });
// 6艇とも B1。選手 1 は 1号艇、ほかは走が無い
const input = (over = {}, one = null) => ({
  venue: "06",
  windSpeed: 2,
  motorFresh: false,
  boats: [1, 2, 3, 4, 5, 6].map((id) => ({
    id,
    grade: "B1",
    flying: false,
    motor2Rate: 30,
    frontTaker: false,
    course: id === 1 ? one : null,
    fRuns: null,
  })),
  ...over,
});
const course1 = (n, x, from = terms.from, to = terms.to) => ({
  n,
  x,
  from,
  to,
});
const base = {
  "gcourse|B1|1": [10000, 4000],
  "pair|B1・B1": [10000, 3000],
  "venue|B1・B1|06": [1000, 300],
};
const families = (list) => list.map((c) => c.family);

// 目立つ物が無ければ①の本人の1行
const flat = pickRaceHints(input({}, course1(100, 40)), data(base));
assert.deepEqual(families(flat), ["person1"]);
assert.equal(flat[0].fallback, true);
// ①の走が無ければ何も出さない
assert.deepEqual(pickRaceHints(input(), data(base)), []);

// ①の本人の差がいちばん大きくても、ほかに線を超える物があればそれが1枚目で、①は2枚目
const wind = { ...base, "vwind|B1・B1|06|5m以上": [400, 60] };
const picked = pickRaceHints(
  input({ windSpeed: 6 }, course1(200, 160)),
  data(wind),
);
assert.deepEqual(families(picked), ["wind", "person1"]);
assert.equal(picked[0].toOne, -1);
assert.equal(picked[1].toOne, 1);
// 風が5m未満なら風は出さない
assert.ok(
  !families(
    pickRaceHints(input({ windSpeed: 4 }, course1(200, 160)), data(wind)),
  ).includes("wind"),
);

// モーター: 2〜6号艇の高い艇は1枚にまとめる。入れ替え直後は使わない
const motorCells = {
  ...base,
  "mk|B1|4": [6000, 1200],
  "mkall|B1|4": [60000, 6000],
  "mk|B1|6": [6000, 500],
  "mkall|B1|6": [60000, 3000],
};
const boats = input().boats.map((b, i) => ({
  ...b,
  motor2Rate: i === 3 || i === 5 ? 45 : 28,
}));
const motor = pickRaceHints(input({ boats }), data(motorCells));
assert.deepEqual(families(motor), ["motor"]);
assert.deepEqual(motor[0].boats, [4, 6]);
assert.deepEqual(
  pickRaceHints(input({ boats, motorFresh: true }), data(motorCells)),
  [],
);

// 本人の期の窓が平均の窓とずれたら、本人を候補にしない。窓の中の一部（新人）は比べる
const self = (from, to) =>
  families(pickRaceHints(input({}, course1(100, 40, from, to)), data(base)));
assert.deepEqual(self("2026-05-01", "2026-10-31"), ["person1"]);
assert.deepEqual(self("2024-11-01", "2026-04-30"), []); // 最新の期が未取り込み
assert.deepEqual(self("2024-11-01", "2026-10-31"), []); // 古い期まで足した
assert.deepEqual(self(null, null), []);

// F持ちの時の本人は、その日の時点で F を持つ走を、そのコースの進入で数える
const run = (fCount, actualCourse, rank1, date = "2026-03-01", over = {}) => ({
  date,
  fCount,
  actualCourse,
  rank1,
  boatNumber: 2,
  ...over,
});
const held = (records) =>
  flyingRuns(records, 2, { flyingFrom: "2025-12-03", to: "2026-12-26" });
assert.deepEqual(
  held([
    run(1, 2, 2),
    run(1, 2, 1),
    run(1, 3, 2),
    run(1, 2, 2, "2025-12-02"),
    run(1, 2, 2, "2026-12-27"),
    run(0, 2, 2, "2026-11-02"),
  ]),
  { n: 2, x: 1 },
);
// F数が空の走は落とさない。直前の値に、その後の F を足す。F した日の走は数えない
const gap = [
  run(1, 2, 2, "2026-02-01"),
  run(null, 2, 2, "2026-03-01"),
  run(null, 2, 1, "2026-04-01"),
  run(null, 2, 2, "2026-05-02"), // 期が変わると 0 から
  run(null, 2, 2, "2026-06-01", { isFlying: true }),
  run(null, 2, 2, "2026-06-02"),
  run(null, 2, 1, "2026-09-01"),
];
assert.deepEqual(held(gap), { n: 5, x: 3 });
assert.deepEqual(held([...gap].reverse()), { n: 5, x: 3 }, "並びに依らない");
// 走の記録より前に始まった期（2025-11〜）は、値のある走が出るまで F の本数が分からないので数えない
assert.deepEqual(
  held([
    run(null, 2, 2, "2025-12-10", { isFlying: true }),
    run(null, 2, 2, "2025-12-11"),
    run(1, 2, 2, "2025-12-20"),
    run(null, 2, 1, "2026-03-01"),
  ]),
  { n: 2, x: 1 },
);

console.log("OK: 龍神ヒントの候補の選び方（見出しの順・①の1行・モーター・風）");
