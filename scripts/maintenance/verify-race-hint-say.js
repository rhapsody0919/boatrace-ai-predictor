/**
 * verify-race-hint-say.js - 龍神ヒントの本人の級の平均との言い分け（2倍以上・半分以下の境目）を守る（BOA-1814）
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
const lines = (race, cells = {}) =>
  raceHintLines(race, {
    cells: { meta, cells: { ...average, ...cells } },
    top: {},
    wind: {},
    loss: null,
  });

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

console.log("OK: 龍神ヒントの本人の級の平均との言い分け");
