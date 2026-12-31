/**
 * verify-race-hint-text.js - 龍神ヒントの一言: 差を言えない時に「やすい」「得意」「苦戦」と書かない・半分に届かない割合を「勝ちやすい」と書かない（BOA-1814）
 *
 * 小さい集計を作って src/pure/raceHintText.js を呼んで見る。
 */
import assert from "node:assert/strict";
import {
  cellVerdict,
  personVerdict,
  raceHintLines,
} from "../../src/pure/raceHintText.js";

// 会場・全国の集計: 200レース以上・z 3以上・3ポイント以上の時だけ言い切る
assert.equal(cellVerdict([372, 205], [1707, 1139]), "down");
assert.equal(
  cellVerdict([150, 83], [1707, 1139]),
  "less",
  "200レース未満は過去形",
);
assert.equal(
  cellVerdict([300, 186], [3000, 2000]),
  "less",
  "z が 3 に届かない",
);
assert.equal(cellVerdict([372, 243], [1707, 1139]), "flat");

// 本人: 差5ポイント未満は「平均くらい」（64.3 対 59.7、75.0 対 70.7）
assert.equal(personVerdict([14, 9], 0.597), "even");
assert.equal(personVerdict([104, 78], 0.707), "even");
assert.equal(personVerdict([91, 37], 0.122), "strong");
assert.equal(
  personVerdict([20, 17], 0.657),
  "above",
  "30走未満は得意と書かない",
);
assert.equal(personVerdict([100, 40], 0.657), "weak");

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
const input = {
  venue: "06",
  venueName: "浜名湖",
  windSpeed: 6,
  motorFresh: false,
  boats: ["松田", "乙", "丙", "丁", "戊", "己"].map((name, i) => ({
    id: i + 1,
    name,
    grade: "A1",
    flying: false,
    motor2Rate: 30,
    frontTaker: false,
  })),
};
// 1号艇の本人: 公式の直近3期 [走, 1着] と、風5m以上の表
const self = (n, x, wn = 0, wx = 0) => ({
  input: {
    ...input,
    boats: input.boats.map((b, i) =>
      i
        ? b
        : {
            ...b,
            course: { n, x, from: "2025-05-01", to: "2026-10-31" },
            fRuns: null,
          },
    ),
  },
  wind: wn >= 10 ? { 1: [1, wn, wx] } : {},
});
const data = {
  cells: {
    meta: {
      m,
      flyingFrom: "2025-12-03",
      to: "2026-12-26",
      terms: { from: "2025-05-01", to: "2026-10-31" },
    },
    cells: {
      "gcourse|A1|1": [10000, 7070],
      "gcourseW|A1|1": [10000, 6570],
      "venue|A1・A1|06": [1707, 1139],
      "pair|A1・A1": [50328, 33857],
      "vwind|A1・A1|06|5m以上": [372, 205],
    },
  },
  top: {},
  wind: {},
  loss: null,
};
const lines = (who, over = {}, cells = data.cells.cells, extra = {}) =>
  raceHintLines(
    { ...who.input, ...over },
    {
      ...data,
      cells: { meta: data.cells.meta, cells },
      wind: who.wind,
      ...extra,
    },
  );
const [wind, one] = lines(self(142, 110, 21, 17));
assert.equal(wind.scope, "浜名湖");
assert.equal(wind.text, "風5m以上の浜名湖では、①の1着が減っていた");
assert.equal(one.text, "①松田は1コースでよく勝っている");
assert.equal(one.n, 142, "今日が風5m以上でも、一言と値は全部の走の成績");
assert.equal(one.wins, 110);
assert.equal(one.rate, 110 / 142);
assert.equal(one.refRate, 0.707);
assert.equal(wind.refLabel, "風を問わず");
// 母数の呼び方は、数えた級で書く
assert.equal(wind.basis, "①がA1・②がA1のレース");
assert.equal(one.basis, null);

// 風の表に無い選手は全部の走の値
const few = lines(self(40, 22)).find((l) => l.family === "person1");
assert.equal(
  few.text,
  "①松田の1コース1着率は、A1平均より低い",
  "40走でも z が 3 に届かない",
);
assert.deepEqual(few.conds, []);

// F持ちの時の本人の成績は、一言に使わず、走数と期間を事実で持つ
const boats = self(100, 40).input.boats.map((b, i) =>
  i ? b : { ...b, flying: true, fRuns: { n: 9, x: 8 } },
);
const held = lines(
  { input: { ...input, boats }, wind: {} },
  { windSpeed: 2 },
).find((l) => l.family === "person1");
assert.equal(held.n, 100);
assert.equal(held.rate, 0.4);
assert.equal(held.wins, 40, "F持ちの9走8勝でなく、全部の走の勝ち数");
assert.equal(held.refLabel, "A1平均");
assert.deepEqual(held.conds, ["F持ち 9走8勝（2025年12月〜2026年12月）"]);

// 半分に届かない割合が全国より高くても「勝ちやすい」と書かない
const low = lines(
  self(0, 0),
  { windSpeed: 2 },
  { "venue|A1・A1|06": [1000, 450], "pair|A1・A1": [50000, 17000] },
);
assert.equal(low[0].text, "浜名湖は、①の1着が全国より多かった");

// 半分に届かない割合を「よく勝っている」と書かない
const lane = (n, x) =>
  lines(self(n, x), { windSpeed: 2 }).find((l) => l.family === "person1").text;
assert.equal(lane(20, 17), "①松田は1コースでよく勝っている");
assert.equal(
  lane(6, 1),
  "①松田の1コースは、まだ6走",
  "走が少ない時は多い・少ないを言わない",
);
assert.equal(lane(100, 47), "①松田は1コースで苦戦");
assert.equal(
  lane(20, 9),
  "①松田の1コース1着率は、A1平均より低い",
  "30走未満は苦戦と書かない",
);

// 1枚だけのレースは、2枚目に①が負けた時の勝ち方を足す
const one1 = (top) =>
  lines(self(100, 72), { windSpeed: 2 }, data.cells.cells, { top });
assert.equal(
  one1({ "06|A1・A1": [150, 2, "差し", 100, 3, "まくり", 50] }).at(-1).family,
  "loss",
);
assert.equal(one1({}).length, 1);
// 本人の期の窓がずれて0枚になるレースも、負け方は出す
const stale = self(100, 72);
stale.input.boats[0].course.to = "2026-04-30";
assert.deepEqual(
  lines(stale, { windSpeed: 2 }, data.cells.cells, {
    top: { "06|A1・A1": [150, 2, "差し", 100, 3, "まくり", 50] },
  }).map((l) => l.family),
  ["loss"],
);

// 本人の級の平均との言い分け: 2倍ちょうど・半分ちょうどが境目。③の F持ちは、線を超える物が1つある形にする土台
const vsGrade = (x, n = 100) =>
  lines(
    {
      input: {
        ...input,
        windSpeed: 2,
        boats: input.boats.map((b) => ({
          ...b,
          grade: "B1",
          flying: b.id === 3,
          course:
            b.id === 2 ? { n, x, from: "2025-05-01", to: "2026-10-31" } : null,
          fRuns: null,
        })),
      },
      wind: {},
    },
    {},
    {
      "gcourse|B1|2": [10000, 1200],
      "F|B1・B1|3|1": [3000, 1800],
      "F|B1・B1|3|0": [30000, 13500],
    },
  ).find((l) => l.family === "person")?.text;
assert.match(vsGrade(24), /②乙の2コース1着率は、B1平均の2倍以上$/);
assert.match(vsGrade(23), /②乙の2コース1着率は、B1平均より高い$/);
assert.match(vsGrade(6), /②乙の2コース1着率は、B1平均の半分以下$/);
assert.match(vsGrade(14, 200), /②乙の2コース1着率は、B1平均より低い$/);

console.log(
  "OK: 龍神ヒントの一言（言い切る線・平均くらい・でも・今日の条件の走）",
);

// F持ちの外の艇の1着が半分に届かない時は、差を言えても「勝ちやすい」と書かない
const flying = (yes, no) => {
  const boats = input.boats.map((b, i) => ({
    ...b,
    flying: i === 1,
    course: null,
  }));
  const cells = { "F|A1・A1|2|1": yes, "F|A1・A1|2|0": no };
  return raceHintLines(
    { ...input, windSpeed: 2, boats },
    { cells: { meta: data.cells.meta, cells }, top: {}, wind: {} },
  )[0].text;
};
assert.equal(
  flying([3000, 1200], [30000, 9500]),
  "全国では、②がF持ちだと、③〜⑥の誰かが勝つ事が多かった",
);

// 前付け: 選ぶ点数は全国、見せる値は会場。文は見せる値の向きで書く
const front = (venueWith, venueWithout) => {
  const who = self(100, 72);
  const boats = who.input.boats.map((b, i) => ({
    ...b,
    frontTaker: i === 2,
  }));
  return lines(
    { ...who, input: { ...who.input, boats } },
    { windSpeed: 2 },
    {
      ...data.cells.cells,
      "front|A1・A1|1": [3000, 1200],
      "front|A1・A1|0": [30000, 20000],
      "vfront|A1・A1|06|1": venueWith,
      "vfront|A1・A1|06|0": venueWithout,
    },
  ).find((l) => l.family === "front");
};
const flat = front([300, 171], [1700, 963]);
assert.equal(flat.text, "浜名湖でイン屋がいる時は、①の1着はほぼ同じだった");
assert.equal(flat.rate, 0.57);
assert.equal(
  front([300, 210], [1700, 900]).text,
  "浜名湖でイン屋がいる時は、①が勝ちやすい",
  "全国と逆の会場は、会場の向きで書く",
);
assert.equal(
  front([150, 60], [1700, 1100]),
  undefined,
  "200レースに届かない集計は一言にしない",
);
assert.equal(
  front([20, 2], [1700, 1100]).text,
  "全国では、イン屋がいる時は①が負けやすい",
  "会場が30走未満なら全国の値と文",
);

// 本人が期の窓のずれで落ちても、ほかの行は欠けず undefined が出ない
const gone = self(100, 72);
gone.input.boats[0].course.to = "2026-04-30";
const left = lines(gone, {}, data.cells.cells, {
  top: { "06|A1・A1": [150, 2, "差し", 100, 3, "まくり", 50] },
});
assert.deepEqual(
  left.map((l) => l.family),
  ["wind", "loss"],
);
assert.ok(!/undefined|NaN/.test(JSON.stringify(left)));

// 差を言えても5ポイント未満は「やすい」と書かない
for (const [n, x, word] of [
  [9000, 5040, "減っていた"],
  [9000, 5760, "増えていた"],
])
  assert.equal(
    front([n, x], [30000, 18000]).text,
    `浜名湖でイン屋がいる時は、①の1着が${word}`,
  );

// 差がちょうど5ポイントの組も「やすい」と書く（50% 対 45% は引くと 0.0499…）
assert.equal(
  front([3000, 1350], [30000, 15000]).text,
  "浜名湖でイン屋がいる時は、①が負けやすい",
);
// 差を言えない比べは過去形
assert.equal(
  front([300, 174], [1700, 918]).text,
  "浜名湖でイン屋がいる時は、①の1着が増えていた",
);

// モーターの文と件数の文。①と外の艇
const motor = (boat, key, baseKey) => {
  const boats = self(0, 0).input.boats.map((b, i) => ({
    ...b,
    course: null,
    motor2Rate: i === boat - 1 ? 45 : 30,
  }));
  return raceHintLines(
    { ...input, windSpeed: 2, boats },
    {
      ...data,
      cells: {
        meta: data.cells.meta,
        cells: { [key]: [1000, 600], [baseKey]: [20000, 10000] },
      },
    },
  )[0];
};
const inside = motor(1, "m1|A1・A1|高", "mall|A1・A1");
assert.equal(inside.text, "全国では、モーター2連率が高い①は1着が増えていた");
assert.equal(
  inside.countText,
  "全国 / ①A1・②A1のレース / ①のモーター2連率が他の5艇の平均より10ポイント以上高い / 1,000レース",
);
const outer = motor(4, "mk|A1|4", "mkall|A1|4");
assert.equal(outer.label, "④の1着率");
assert.equal(
  outer.countText,
  "全国 / ④A1のレース / ④のモーター2連率が他の5艇の平均より10ポイント以上高い / 1,000レース",
);

// F持ちの外の艇の名前は、F持ちより外の艇番
const second = self(0, 0).input.boats.map((b, i) => ({
  ...b,
  flying: i === 1,
  course: null,
}));
assert.equal(
  raceHintLines(
    { ...input, windSpeed: 2, boats: second },
    {
      ...data,
      cells: {
        meta: data.cells.meta,
        cells: {
          "F|A1・A1|2|1": [3000, 1200],
          "F|A1・A1|2|0": [30000, 9500],
        },
      },
    },
  )[0].label,
  "③〜⑥の誰かが1着",
);

// 200レース未満の集計は一言にせず、1枚目の中に件数つきで残す
const thinCells = {
  ...data.cells.cells,
  "front|A1・A1|1": [5000, 2000],
  "front|A1・A1|0": [40000, 26000],
  "vfront|A1・A1|06|1": [72, 30],
  "vfront|A1・A1|06|0": [900, 500],
};
const takers = self(0, 0).input.boats.map((b, i) => ({
  ...b,
  course: null,
  frontTaker: i === 4,
}));
const kept = raceHintLines(
  { ...input, windSpeed: 2, boats: takers },
  { ...data, cells: { meta: data.cells.meta, cells: thinCells } },
);
assert.ok(kept.every((l) => l.family !== "front"));
assert.equal(kept[0].extras[0].family, "front");
assert.equal(kept[0].extras[0].rate, 30 / 72);
assert.match(kept[0].extras[0].countText, /72レース$/);
// 本人の値が無く少ない集計しか無い時は、会場の①の1着率を出す
const only = raceHintLines(
  {
    ...input,
    windSpeed: 2,
    boats: self(0, 0).input.boats.map((b) => ({ ...b, course: null })),
  },
  {
    ...data,
    cells: {
      meta: data.cells.meta,
      cells: { "venue|A1・A1|06": [150, 60], "pair|A1・A1": [50000, 30000] },
    },
  },
);
assert.equal(only[0].family, "venue");

// 数字には名前を、件数には数えた条件を添える。30走未満は回数で言う
assert.equal(wind.label, "①の1着率");
assert.equal(
  wind.countText,
  "浜名湖 / ①A1・②A1のレース / 風5m以上 / 372レース",
);
assert.equal(one.label, "松田の1着率");
assert.equal(one.refLabel, "A1平均");
assert.equal(one.countText, "本人 / 1コース / 142走（2025年5月〜2026年10月）");
assert.deepEqual(one.conds, ["風5m以上 21走17勝（2025年5月〜2026年10月）"]);

// 下の向き: 50%以上なら「負けやすい」と書かない
const venue = (n, x) =>
  lines(
    self(0, 0),
    { windSpeed: 2 },
    {
      "venue|A1・A1|06": [n, x],
      "pair|A1・A1": [50000, 37000],
    },
  )[0].text;
assert.equal(venue(1000, 652), "浜名湖は、①の1着が全国より少なかった");
assert.equal(venue(1000, 450), "浜名湖は、①が負けやすい");
assert.equal(
  front([300, 190], [1700, 1300]).text,
  "浜名湖でイン屋がいる時は、①の1着が減っていた",
  "半分以上の割合は「負けやすい」と書かない",
);
