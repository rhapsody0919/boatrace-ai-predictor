/**
 * verify-race-hint-order.js - 龍神ヒントの並べる順（今日の話を先に・風と会場・①が負けた時の席）と、F持ちを①の側で言う事を守る（BOA-1814）
 */
import assert from "node:assert/strict";
import { raceHintLines } from "../../src/pure/raceHintText.js";

const terms = { from: "2025-05-01", to: "2026-10-31" };
const meta = {
  m: {
    one: 30,
    lane: 88,
    F: 220,
    venue: 134,
    wind: 140,
    motor1: 107,
    motorK: 81,
    front: 44,
  },
  flyingFrom: "2025-12-03",
  to: "2026-12-26",
  terms,
};
// 6艇とも B1。courses は艇番 → [走, 1着]、flying は F持ちの艇番
const input = (courses, { flying = [], windSpeed = 2 } = {}) => ({
  venue: "06",
  venueName: "浜名湖",
  windSpeed,
  motorFresh: false,
  boats: [1, 2, 3, 4, 5, 6].map((id) => ({
    id,
    name: "松田",
    grade: "B1",
    flying: flying.includes(id),
    motor2Rate: 30,
    frontTaker: false,
    course: courses[id]
      ? { n: courses[id][0], x: courses[id][1], ...terms }
      : null,
    fRuns: null,
  })),
});
const average = Object.fromEntries(
  [1, 2, 3, 4, 5, 6].map((c) => [
    `gcourse|B1|${c}`,
    [10000, c === 1 ? 4500 : 1200],
  ]),
);
const top = { "06|B1・B1": [1000, 2, "差し", 400, 3, "まくり", 100] };
const lines = (race, cells = {}) =>
  raceHintLines(race, {
    cells: { meta, cells: { ...average, ...cells } },
    top,
    wind: {},
    loss: null,
  });
const families = (race, cells) => lines(race, cells).map((l) => l.family);

// ①がF持ちの表の値は②〜⑥の勝ち。画面には①の1着を出す
const flyingOne = lines(input({}, { flying: [1] }), {
  "F|B1・B1|1|1": [3000, 1800],
  "F|B1・B1|1|0": [30000, 13500],
})[0];
assert.equal(flyingOne.text, "全国では、①がF持ちだと①の1着が減っていた");
assert.deepEqual(
  [flyingOne.label, flyingOne.rate, flyingOne.refLabel, flyingOne.refRate],
  ["①の1着率", 0.4, "Fなし", 0.55],
);

// 級の平均の 2倍ちょうど・半分ちょうど。③の F持ちは、線を超える物が1つある形にする土台
const second = (x, n = 100) =>
  lines(input({ 2: [n, x] }, { flying: [3] }), {
    "F|B1・B1|3|1": [3000, 1800],
    "F|B1・B1|3|0": [30000, 13500],
  }).find((l) => l.family === "person")?.text;
assert.match(second(24), /②松田の2コース1着率は、B1平均の2倍以上$/);
assert.match(second(23), /②松田の2コース1着率は、B1平均より高い$/);
assert.match(second(6), /②松田の2コース1着率は、B1平均の半分以下$/);
assert.match(second(14, 200), /②松田の2コース1着率は、B1平均より低い$/);

// ①の本人が「得意」まで言えない時は今日の話が先頭。言える時は今までの順
const cells = {
  "F|B1・B1|2|1": [3000, 1800],
  "F|B1・B1|2|0": [30000, 13500],
};
const motorLead = (one) => {
  const race = input({ 1: one, 4: [200, 100] }, { flying: [2] });
  return families(race, cells);
};
assert.equal(motorLead([30, 17])[0], "flying");
assert.equal(motorLead([30, 17])[1], "person1");
assert.equal(motorLead([200, 160])[0], "person");

// ①の本人と会場の「①が勝つ話」が2枚並ぶ時は、「①が負けた時は」が会場より先
const venue = (x) => ({
  "venue|B1・B1|06": [1000, x],
  "pair|B1・B1": [50000, 25000],
});
assert.deepEqual(families(input({ 1: [200, 160] }), venue(700)), [
  "person1",
  "loss",
  "venue",
]);
assert.deepEqual(
  families(input({ 1: [200, 160], 2: [200, 100] }), venue(700)),
  ["person", "person1", "loss"],
);
// 向きが逆なら会場の行はそのままで、空いた席の後ろに足す
assert.deepEqual(families(input({ 1: [200, 160] }), venue(300)), [
  "person1",
  "venue",
  "loss",
]);
// 3枚そろっていて向きが逆なら、足さない
assert.ok(
  !families(input({ 1: [200, 160], 2: [200, 100] }), venue(300)).includes(
    "loss",
  ),
);

console.log("OK: 龍神ヒントの並べる順と F持ちの言い方");
