/**
 * verify-race-hint-sentences.js - 龍神ヒントの一言を、実際の集計の全部の級の組×24会場×条件で作り、言い方の崩れが無いことを守る（BOA-1814）
 *
 * 「差なし」を書かない・全国の集計は「全国では、」で始める・「得意」は半分以上だけ・「負けやすい」は半分未満だけ・
 * 200レース未満の会場は値だけ。種類ごとに、ほかの種類のセルを抜いた集計を渡して1枚目に出させる。
 * 文の一覧は SENTENCES_OUT=<ファイル> で書き出せる。
 */
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { readRaceHint } from "../../src/pure/raceHintCells.js";
import { raceHintLines, SAY_LINES } from "../../src/pure/raceHintText.js";

const read = (name) =>
  JSON.parse(
    readFileSync(new URL(`../../src/data/raceHint/${name}`, import.meta.url)),
  );
const data = readRaceHint(read("cells.json"), read("loss.json"));
const { cells, meta } = data.cells;
const GRADES = ["A1", "A2", "B1", "B2"];
const VENUES =
  "桐生 戸田 江戸川 平和島 多摩川 浜名湖 蒲郡 常滑 津 三国 びわこ 住之江 尼崎 鳴門 丸亀 児島 宮島 徳山 下関 若松 芦屋 福岡 唐津 大村".split(
    " ",
  );

const only = (keep) =>
  Object.fromEntries(Object.entries(cells).filter(([k]) => keep(k)));
const sentences = new Map();
const run = (kind, input, sub, extra = {}) =>
  raceHintLines(input, {
    ...data,
    cells: { meta, cells: sub },
    top: {},
    wind: {},
    ...extra,
  }).map((line) => {
    const key = `${kind}\t${line.text}`;
    if (!sentences.has(key)) sentences.set(key, line);
    return line;
  });

const boats = (grades, over = () => ({})) =>
  grades.map((grade, i) => ({
    id: i + 1,
    name: "松田",
    grade,
    flying: false,
    motor2Rate: 30,
    frontTaker: false,
    course: null,
    fRuns: null,
    ...over(i + 1),
  }));
const race = (v, pair, over, rest = {}) => ({
  venue: String(v + 1).padStart(2, "0"),
  venueName: VENUES[v],
  windSpeed: 1,
  motorFresh: false,
  boats: boats([...pair, ...pair, ...pair], over),
  ...rest,
});

const pairs = GRADES.flatMap((a) => GRADES.map((b) => [a, b]));
for (const pair of pairs)
  VENUES.forEach((_, v) => {
    const key = `${pair[0]}・${pair[1]}`;
    const venueKey = `venue|${key}|${String(v + 1).padStart(2, "0")}`;
    const venueCells = only((k) => k === venueKey || k === `pair|${key}`);
    run("会場", race(v, pair), venueCells);
    // 少ない集計しか残らない時の会場の1枚（並み・200レース未満はここで出る）
    const vwind = `vwind|${venueKey.slice(6)}|5m以上`;
    run("会場", race(v, pair, undefined, { windSpeed: 6 }), {
      ...venueCells,
      [vwind]: [10, 5],
    });
    run(
      "風",
      race(v, pair, undefined, { windSpeed: 6 }),
      only((k) => k === venueKey || k === vwind),
    );
    const taker = (no) => ({ frontTaker: no === 5 });
    run(
      "イン屋",
      race(v, pair, taker),
      only((k) => k.startsWith("front|") || k.startsWith("vfront|")),
    );
    run(
      "イン屋",
      race(v, pair, taker),
      only((k) => k.startsWith("front|")),
    );
    run("負けた時", race(v, pair), {}, { top: data.top });
  });
for (const pair of pairs) {
  for (const k of [1, 2, 3])
    run(
      "F持ち",
      race(0, pair, (no) => ({ flying: no === k })),
      only((key) => key.startsWith("F|")),
    );
  for (const rate of [15, 45])
    run(
      "モーター",
      race(0, pair, (no) => ({ motor2Rate: no === 1 ? rate : 30 })),
      only((k) => k.startsWith("m1|") || k.startsWith("mall|")),
    );
  for (const no of [2, 3, 4, 5, 6])
    run(
      "モーター",
      race(0, pair, (n) => ({ motor2Rate: n === no ? 45 : 30 })),
      only((k) => k.startsWith("mk|") || k.startsWith("mkall|")),
    );
}
// 本人: 級×コース×走数×割合。1枚目が無い時と、①に不利な風の行の後ろ（2枚目）
for (const grade of GRADES)
  for (const course of [1, 2, 3, 4, 5, 6])
    for (const n of [6, 20, 100])
      for (let step = 0; step <= 10; step++) {
        const x = Math.round((n * step) / 10);
        const own = (more) => (no) =>
          no === course
            ? { course: { n, x, ...meta.terms }, ...more }
            : undefined;
        const base = only(
          (k) => k.startsWith("gcourse") && k.endsWith(`|${course}`),
        );
        const grades = [grade, grade];
        run("本人", race(0, grades, own()), base);
        run(
          "本人",
          race(0, grades, own({ flying: true, fRuns: { n, x } })),
          base,
        );
        const wind = { [course]: [course, n, x] };
        run("本人", race(0, grades, own(), { windSpeed: 6 }), base, { wind });
        const lead = {
          ...base,
          [`venue|${grade}・${grade}|01`]: [1000, 700],
          [`vwind|${grade}・${grade}|01|5m以上`]: [1000, 400],
        };
        run("本人", race(0, grades, own(), { windSpeed: 6 }), lead, { wind });
      }

const NATIONAL = ["flying", "motor"];
for (const [key, line] of sentences) {
  const text = line.text;
  assert.ok(!/差なし|並み|undefined|NaN/.test(text), key);
  assert.ok(!/(はは|のの|がが|をを|にに|でで|、、|はで|のが)/.test(text), key);
  if (NATIONAL.includes(line.family)) assert.match(text, /^全国では、/, key);
  if (line.family === "front" && line.scope === "全国")
    assert.match(text, /^全国では、/, key);
  if (line.family === "venue") assert.ok(line.n >= SAY_LINES.venueMin, key);
  if (text.includes("平均くらい")) assert.ok(line.boats[0] === 1, key);
  assert.ok(!/(少ない|多い|少なめ|多め|くらい)$/.test(text), key);
  if (/得意|よく勝っている/.test(text))
    assert.ok(line.rate >= SAY_LINES.often, key);
  if (text.includes("負けやすい")) assert.ok(line.rate < SAY_LINES.lost, key);
  if (line.family === "venue" && line.n < SAY_LINES.races)
    assert.match(text, /の①、[0-9]+レースで1着率[0-9.]+%$/, key);
}
const families = new Set([...sentences.values()].map((l) => l.family));
assert.deepEqual(
  [...families].sort(),
  ["flying", "front", "loss", "motor", "person", "person1", "venue", "wind"],
  "全部の種類の文を作っている",
);
if (process.env.SENTENCES_OUT)
  writeFileSync(
    process.env.SENTENCES_OUT,
    [...sentences]
      .map(([k, l]) => `${k}\t${l.refLabel}\t${l.countText}`)
      .sort()
      .join("\n"),
  );
// 1枚目の本人が条件つきで平均くらいの時、2枚目に「ただ、」を付けない
const lead = boats(["A1", "A1", "A1", "A1", "A1", "A1"], (no) =>
  no <= 2 ? { course: { n: 100, x: no === 1 ? 90 : 40, ...meta.terms } } : {},
);
const flat = raceHintLines(
  { ...race(5, ["A1", "A1"], undefined, { windSpeed: 6 }), boats: lead },
  {
    cells: {
      meta,
      cells: {
        "gcourse|A1|1": [10000, 7000],
        "gcourse|A1|2": [10000, 1000],
        "gcourseW|A1|2": [1000, 100],
      },
    },
    top: {},
    wind: { 2: [2, 20, 2] },
  },
).map((l) => l.text);
assert.deepEqual(flat, [
  "②松田は強い風の2コースで20走2勝",
  "①松田は1コースが得意",
]);
// 10レース未満の会場の値は行にしない
for (const [n, shown] of [
  [9, 0],
  [12, 1],
]) {
  const sub = {
    "venue|A1・A1|01": [n, 0],
    "pair|A1・A1": [50000, 30000],
    "vwind|A1・A1|01|5m以上": [10, 5],
  };
  const out = raceHintLines(
    race(0, ["A1", "A1"], undefined, { windSpeed: 6 }),
    {
      ...data,
      cells: { meta, cells: sub },
      top: {},
      wind: {},
    },
  );
  assert.equal(out.length, shown);
}
console.log(`OK: 龍神ヒントの一言 ${sentences.size}通り（言い方の崩れなし）`);
