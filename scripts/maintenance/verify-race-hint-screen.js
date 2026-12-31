// 龍神ヒントの画面の入力（取れない値は null）・表示の形（期間の折り返し・内訳の合計）・少ない集計を一言にしないことを守る
import assert from "node:assert/strict";
import { buildRaceHintInput } from "../../src/pure/raceHintInput.js";
import { raceHintLines } from "../../src/pure/raceHintText.js";
import {
  lossAll,
  lossByBoat,
  countNotes,
  frontPeriod,
  hasDetail,
  helpText,
  todayNote,
  periodParts,
} from "../../src/pure/raceHintView.js";

const meta = {
  flyingFrom: "2025-12-03",
  to: "2026-12-26",
  terms: { from: "2025-05-01", to: "2026-10-31" },
};
const players = [1, 2, 3, 4, 5, 6].map((no) => ({
  number: no,
  racerId: 4000 + no,
  name: `松田\u3000太郎${no}`,
  grade: "A1",
  motor2Rate: no === 6 ? "" : "33.5",
}));
const run = {
  date: "2026-03-01",
  fCount: 1,
  actualCourse: 1,
  rank1: 1,
  boatNumber: 1,
};
const args = {
  raceId: "2026-12-30-06-12",
  venueName: "浜名湖",
  players,
  entries: [{ boat_number: 1, f_count: 1 }],
  courseRows: [
    {
      boat: 1,
      entries: 64,
      wins: 40,
      periods: [
        { range: "2026/05/01〜2026/10/31" },
        { range: "2025/05/01〜2025/10/31" },
      ],
    },
    { boat: 2, entries: 0, wins: 0, periods: [] },
  ],
  // 取得は全員ぶんを返す
  front: Object.fromEntries(
    players.map((p) => [p.racerId, { isInya: p.number === 5 }]),
  ),
  records: { 4001: [run] },
  windSpeed: 6,
  motorStart: "2026-04-01",
  meta,
};
const input = buildRaceHintInput(args);
assert.equal(input.venue, "06");
assert.equal(input.motorFresh, false);
assert.deepEqual(input.boats[0], {
  id: 4001,
  name: "松田",
  grade: "A1",
  flying: true,
  motor2Rate: 33.5,
  frontTaker: false,
  course: { n: 64, x: 40, from: "2025-05-01", to: "2026-10-31" },
  fRuns: { n: 1, x: 1 },
});
assert.equal(input.boats[1].course, null);
// F数・前付けが取れていない艇は、F なし・前付けでない（false）にしない
for (const entries of [[], [{ boat_number: 1, f_count: null }]]) {
  const b = buildRaceHintInput({ ...args, entries, front: undefined }).boats[0];
  assert.deepEqual([b.flying, b.frontTaker], [null, null]);
}
assert.equal(input.boats[4].frontTaker, true);
assert.equal(input.boats[5].motor2Rate, null);
for (const motorStart of ["2026-12-01", null])
  assert.equal(
    buildRaceHintInput({ ...args, motorStart }).motorFresh,
    true,
    "入れ替えの直後と開始日が分からない時はモーターを使わない",
  );
assert.equal(buildRaceHintInput({ ...args, players: players.slice(1) }), null);

assert.deepEqual(
  periodParts("90走11勝（2025年5月〜2026年10月） / 1,911レース")
    .filter((p) => p.keep)
    .map((p) => p.text),
  ["90走11勝", "（2025年5月〜", "2026年10月）", "1,911レース"],
);

const rows = [
  [2, "差し", 66],
  [2, "逃げ", 2],
  [3, "まくり", 106],
  [3, "差し", 9],
  [3, "まくり差し", 72],
].map(([boat, way, count]) => ({
  boat,
  label: `${"①②③"[boat - 1]}の${way}`,
  count,
  rate: count / 255,
}));
const sum = (list) => list.reduce((a, r) => a + r.count, 0);
assert.equal(sum(lossAll(rows, 255)), 255);
assert.equal(lossAll(rows, 255).at(-1).label, "ほか");
assert.equal(sum(lossByBoat(rows, 255)), 255);
assert.deepEqual(lossByBoat(rows, 255)[1].ways, ["まくり", "まくり差し"]);
// 件数が200未満の集計は一言にせず、1枚目の中に件数つきで残す
const data = {
  cells: {
    meta: { ...meta, from: "2019-05-01", m: { front: 0, venue: 0 } },
    cells: {
      "pair|A1・A1": [50000, 30000],
      "venue|A1・A1|06": [150, 60],
    },
  },
  wind: {},
  top: {},
};
const thin = raceHintLines(
  { ...input, venueName: "浜名湖", motorFresh: true, windSpeed: 1 },
  data,
);
assert.equal(thin[0].family, "venue", "少ない集計しか無い時は会場の値を出す");
data.cells.cells["front|A1・A1|1"] = [5000, 2000];
data.cells.cells["front|A1・A1|0"] = [40000, 26000];
data.cells.cells["vfront|A1・A1|06|1"] = [72, 30];
data.cells.cells["vfront|A1・A1|06|0"] = [900, 500];
data.cells.cells["venue|A1・A1|06"] = [3000, 1500];
const next = raceHintLines({ ...input, venueName: "浜名湖" }, data);
assert.ok(next.every((l) => l.family !== "front"));
assert.equal(next[0].extras[0].family, "front");
assert.match(next[0].extras[0].countText, /72レース$/);
// 前付けの期間は、走の記録が2年に満たない間は実際の始まりを書く
assert.equal(frontPeriod("2026-12-31"), "2025年12月からの");
assert.equal(frontPeriod("2028-01-10"), "直近2年の");
assert.equal(countNotes(["venue"]).length, 1);
assert.match(countNotes(["motor"])[0][1], /入れ替えから90日/);
assert.equal(countNotes(["wind"])[1][0], "風");
// 閉じた形の今日の話と、開く足しがあるか
assert.equal(
  todayNote({ family: "front", boats: [5] }, input),
  "今日は⑤松田がイン屋（前付けが多い）",
);
assert.equal(
  todayNote({ family: "motor", boats: [1] }, input),
  "今日の①は33.5%",
);
assert.equal(todayNote({ family: "venue", boats: [] }, input), "");
assert.equal(hasDetail({ family: "person1", conds: [] }), false);
assert.equal(
  hasDetail({ family: "person1", conds: ["風5m以上 10走1勝"] }),
  false,
);
assert.equal(hasDetail({ family: "venue" }), false);
assert.equal(hasDetail({ family: "motor" }), true);
assert.equal(
  todayNote(
    {
      family: "person1",
      conds: ["風5m以上 17走14勝（2025年5月〜2026年10月）"],
    },
    input,
  ),
  "今日の条件: 風5m以上 17走14勝",
);
assert.equal(
  hasDetail({ family: "person", conds: ["風5m以上 10走1勝"] }),
  true,
);
assert.match(
  helpText({ family: "front" }, "2026-12-30"),
  /前付けが多い: 2025年12月から/,
);
assert.match(
  helpText({ family: "person", conds: ["風5m以上 1走0勝"] }, "2026-12-30"),
  /風: /,
);
// ①が負けた時の閉じた行は、艇の勝ちの割合と、名指した決まり手の割合
const loss = raceHintLines(
  { ...input, boats: input.boats.map((b) => ({ ...b, course: null })) },
  {
    cells: { meta: { ...meta, m: {} }, cells: {} },
    top: { "06|A1・A1": [200, 2, "差し", 100, 3, "まくり", 50, [120, 50]] },
    loss: {
      "loss|06|A1・A1|2|差し": [100],
      "loss|06|A1・A1|2|まくり": [20],
      "loss|06|A1・A1|3|まくり": [50],
    },
    wind: {},
  },
).find((l) => l.family === "loss");
assert.deepEqual(loss.winners, [
  { boat: 2, label: "②の勝ち", rate: 0.6, ways: [{ way: "差し", rate: 0.5 }] },
]);

console.log("OK: 龍神ヒントの画面の入力と表示の形");
