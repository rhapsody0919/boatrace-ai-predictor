/**
 * verify-race-hint-lines.js - 龍神ヒントの本人の一言と数字が、並べる順を決めた値（全部の走）から出ることと、言い分けの境目・並べる順を守る（BOA-1814）
 *
 * F持ち・風5m以上の本人の成績は一言にも値にも使わない。向き（多め・少なめ）・10レースちょうど・「ただ、」の向き・
 * 1枚目が場の行の時・F持ちの走の級別の期の区切りを見る。
 */
import assert from "node:assert/strict";
import { flyingRuns } from "../../src/pure/raceHintPick.js";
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
// 6艇とも B1。courses は艇番 → [走, 1着]
const input = (courses, over = {}) => ({
  venue: "06",
  venueName: "浜名湖",
  windSpeed: 6,
  motorFresh: false,
  boats: [1, 2, 3, 4, 5, 6].map((id) => ({
    id,
    name: "松田",
    grade: "B1",
    flying: false,
    motor2Rate: 30,
    frontTaker: false,
    course: courses[id]
      ? { n: courses[id][0], x: courses[id][1], ...terms }
      : null,
    fRuns: null,
  })),
  ...over,
});
const average = Object.fromEntries(
  [1, 2, 3, 4, 5, 6].map((c) => [
    `gcourse|B1|${c}`,
    [10000, c === 1 ? 4500 : 1200],
  ]),
);
const lines = (race, cells = {}, wind = {}) =>
  raceHintLines(race, {
    cells: { meta, cells: { ...average, ...cells } },
    top: {},
    wind,
    loss: null,
  });
const person = (race, boat, cells, wind) =>
  lines(race, cells, wind).find(
    (l) => l.family.startsWith("person") && l.boats[0] === boat,
  );

// 全体が強くて風が弱い例と、その逆。どちらも一言と値は全体で、風の成績は事実で持つ（①は行を出すための土台）
const lead = [200, 150];
for (const [all, windy, text] of [
  [[40, 9], [10, 1], "②松田の2コース1着率は、B1平均より高かった"],
  [[100, 5], [10, 8], "②松田の2コース1着率は、B1平均の半分以下だった"],
]) {
  const race = input({ 1: lead, 2: all });
  const line = person(race, 2, {}, { 2: [2, ...windy] });
  assert.ok(line.text.endsWith(text), line.text);
  assert.deepEqual([line.n, line.wins, line.refRate], [...all, 0.12]);
  assert.equal(line.rate, all[1] / all[0]);
  assert.deepEqual(line.conds, [
    `風5m以上 ${windy[0]}走${windy[1]}勝（2025年5月〜2026年10月）`,
  ]);
}
// 1コースの本人の向き。弱い値を「多め」と書かない
const one = (all) => person(input({ 1: all }), 1).text;
assert.equal(one([100, 36]), "①松田の1コース1着率は、B1平均より低かった");
assert.equal(one([20, 12]), "①松田は1コースでよく勝っている");
// 差を言えて半分に届かない時は「多かった」
assert.equal(
  person(input({ 2: [100, 40] }), 2).text,
  "②松田の2コース1着率は、B1平均の2倍以上",
);

// 会場の値は10レースちょうどから出す
const venueCells = (n) => ({
  "venue|B1・B1|06": [n, 0],
  "pair|B1・B1": [50000, 25000],
  "vwind|B1・B1|06|5m以上": [10, 5],
});
assert.ok(!lines(input({}), venueCells(9)).some((l) => l.family === "venue"));
assert.ok(lines(input({}), venueCells(10)).some((l) => l.family === "venue"));
assert.equal(
  lines(input({}), venueCells(10)).find((l) => l.family === "venue").refLabel,
  "全国の①B1・②B1",
);

// 1枚目が①以外の本人: 2枚目は①への向きが逆の時だけ「ただ、」。②が強いのは①に不利なので、①が強い時に付く
const calm = { windSpeed: 2 };
const two = lines(input({ 1: [30, 17], 2: [200, 100] }, calm));
assert.deepEqual(
  two.map((l) => [l.boats[0], l.text.startsWith("ただ、")]),
  [
    [2, false],
    [1, true],
  ],
);
const same = lines(input({ 1: [30, 9], 2: [200, 100] }, calm));
assert.deepEqual(
  same.map((l) => l.text.startsWith("ただ、")),
  [false, false],
);
// 1枚目が場の行・2枚目が本人。①が弱い場の後ろの、①が強い本人には「ただ、」を付ける
const venueLead = lines(input({ 1: [30, 21] }, calm), {
  "venue|B1・B1|06": [1000, 300],
  "pair|B1・B1": [50000, 25000],
});
assert.deepEqual(
  venueLead.map((l) => [l.family, l.text.startsWith("ただ、")]),
  [
    ["venue", false],
    ["person1", true],
  ],
);

// 風の話が出るレースは、風を問わない会場の話を出さない
assert.deepEqual(
  lines(input({}), {
    "venue|B1・B1|06": [1000, 300],
    "pair|B1・B1": [50000, 25000],
    "vwind|B1・B1|06|5m以上": [1000, 100],
  }).map((l) => l.family),
  ["wind"],
);

// F持ちの走は級別の期（5/1〜10/31・11/1〜4/30）ごと。起点の無い走は数えない
const run = (date, isFlying = false) => ({
  date,
  fCount: null,
  isFlying,
  actualCourse: 1,
  rank1: 1,
  boatNumber: 1,
});
const count = (records) =>
  flyingRuns(records, 1, { flyingFrom: "2025-12-03", to: "2027-12-31" });
assert.deepEqual(
  count([
    run("2026-11-20", true),
    run("2026-12-05"),
    run("2027-04-30"),
    run("2027-05-01"),
  ]),
  { n: 2, x: 2 },
);
assert.deepEqual(
  count([run("2026-05-01", true), run("2026-10-31"), run("2026-11-01")]),
  { n: 1, x: 1 },
);
assert.deepEqual(
  count([run("2026-05-02"), run("2026-06-01"), run("2026-07-01")]),
  { n: 0, x: 0 },
);

// 級の平均との言い分け: 2倍ちょうど・半分ちょうどと、30走の境目。③の F持ちは、線を超える物が1つある形にする土台
const vsGrade = (x, n = 100) => {
  const race = input({ 2: [n, x] }, { windSpeed: 2 });
  race.boats[2].flying = true;
  return lines(race, {
    "F|B1・B1|3|1": [3000, 1800],
    "F|B1・B1|3|0": [30000, 13500],
  }).find((l) => l.family === "person")?.text;
};
assert.match(vsGrade(24), /②松田の2コース1着率は、B1平均の2倍以上$/);
assert.match(vsGrade(23), /②松田の2コース1着率は、B1平均より高い$/);
assert.match(vsGrade(6), /②松田の2コース1着率は、B1平均の半分以下だった$/);
assert.match(vsGrade(14, 200), /②松田の2コース1着率は、B1平均より低かった$/);
assert.match(vsGrade(8, 30), /B1平均の2倍以上だった$/);
assert.match(vsGrade(8, 29), /B1平均より高かった$/);
// ①は級の平均が高いので、半分以下の境目はここで見る
assert.equal(one([30, 6]), "①松田の1コース1着率は、B1平均の半分以下だった");
assert.equal(one([29, 6]), "①松田の1コース1着率は、B1平均より低かった");

// 並べる順（今日の話を先に・風と会場・①が負けた時の席）と、F持ちを①の側で言う事
{
  // 風は弱い。flying は F持ちの艇番
  const withF = (courses, flying = []) => {
    const race = input(courses, { windSpeed: 2 });
    for (const id of flying) race.boats[id - 1].flying = true;
    return race;
  };
  const top = { "06|B1・B1": [1000, 2, "差し", 400, 3, "まくり", 100] };
  const ordered = (race, cells = {}) =>
    raceHintLines(race, {
      cells: { meta, cells: { ...average, ...cells } },
      top,
      wind: {},
      loss: null,
    });
  const families = (race, cells) => ordered(race, cells).map((l) => l.family);

  // ①がF持ちの表の値は②〜⑥の勝ち。画面には①の1着を出す
  const flyingOne = ordered(withF({}, [1]), {
    "F|B1・B1|1|1": [3000, 1800],
    "F|B1・B1|1|0": [30000, 13500],
  })[0];
  assert.equal(flyingOne.text, "全国では、①がF持ちだと①の1着が減っていた");
  assert.deepEqual(
    [flyingOne.label, flyingOne.rate, flyingOne.refLabel, flyingOne.refRate],
    ["①の1着率", 0.4, "Fなし", 0.55],
  );

  // ①の本人が「得意」まで言えない時は今日の話が先頭。言える時は今までの順
  const cells = {
    "F|B1・B1|2|1": [3000, 1800],
    "F|B1・B1|2|0": [30000, 13500],
  };
  const motorLead = (one) => {
    const race = withF({ 1: one, 4: [200, 100] }, [2]);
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
  assert.deepEqual(families(withF({ 1: [200, 160] }), venue(700)), [
    "person1",
    "loss",
    "venue",
  ]);
  assert.deepEqual(
    families(withF({ 1: [200, 160], 2: [200, 100] }), venue(700)),
    ["person", "person1", "loss"],
  );
  // 向きが逆なら会場の行はそのままで、空いた席の後ろに足す
  assert.deepEqual(families(withF({ 1: [200, 160] }), venue(300)), [
    "person1",
    "venue",
    "loss",
  ]);
  // 3枚そろっていて向きが逆なら、足さない
  assert.ok(
    !families(withF({ 1: [200, 160], 2: [200, 100] }), venue(300)).includes(
      "loss",
    ),
  );

  // ①の本人が「平均くらい」の時は、①が負けた時・相手の本人・①の本人の順
  assert.deepEqual(families(withF({ 1: [100, 47] })), ["loss", "person1"]);
  assert.deepEqual(families(withF({ 1: [100, 49], 2: [200, 60] })), [
    "loss",
    "person",
    "person1",
  ]);
  // 相手の話が無ければ先頭のまま
  assert.deepEqual(
    raceHintLines(withF({ 1: [100, 47] }), {
      cells: { meta, cells: average },
      top: {},
      wind: {},
      loss: null,
    }).map((l) => l.family),
    ["person1"],
  );
}

console.log("OK: 龍神ヒントの本人の一言の値と言い分けの境目");
