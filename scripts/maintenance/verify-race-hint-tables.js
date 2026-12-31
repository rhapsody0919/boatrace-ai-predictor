/**
 * verify-race-hint-tables.js - 龍神ヒントの集計が、そのレースより後に分かる事を混ぜず、平均の期間を守り、詰めた値を読み戻せる（BOA-1814）
 *
 * 小さい走を作って scripts/analysis/race-hint/tables.mjs と src/pure/raceHintCells.js を呼んで見る。DB には接続しない。
 */
import assert from "node:assert/strict";
import { topLosses } from "../analysis/race-hint/build.mjs";
import { parseRace } from "../analysis/race-hint/rows.mjs";
import { walk } from "../analysis/race-hint/tables.mjs";
import { readRaceHint, unpackCells } from "../../src/pure/raceHintCells.js";

// 艇番:登番:級:コース:着:ST:FかL:モーター2連率
const race = (id, winner, { f1 = false, wind = 2 } = {}) =>
  parseRace(
    `${id}|${[1, 2, 3, 4, 5, 6]
      .map((no) =>
        [
          no,
          1000 + no,
          "A1",
          no,
          no === winner ? 1 : no === 1 ? winner : no,
          "0.15",
          no === 1 && f1 ? 1 : 0,
          "30",
        ].join(":"),
      )
      .join(",")}|北|${wind}|逃げ`,
  );

const { T } = walk(
  [
    race("2025-04-30-01-01", 1, { wind: 6 }), // 直近3期より前
    race("2026-01-10-01-01", 1, { f1: true }), // ①がここで F
    race("2026-01-10-01-02", 2), // 同じ日は F 持ちに数えない
    race("2026-01-11-01-01", 3, { wind: 6 }),
    race("2026-11-01-01-01", 1, { wind: 6 }), // 直近3期より後で、次の級別の期
  ],
  { from: "2025-05-01", to: "2026-10-31" },
);
assert.deepEqual(T["F|A1・A1|1|0"], [4, 1], "F の当日まで・次の期は F なし");
assert.deepEqual(T["F|A1・A1|1|1"], [1, 1], "次の日から F 持ち");
assert.deepEqual(T["gcourse|A1|1"], [3, 1], "平均は直近3期だけ");
assert.deepEqual(T["gcourseW|A1|1"], [1, 0]);
assert.deepEqual(T["gcourseF|A1|1"], [1, 0]);
assert.deepEqual(T["vwind|A1・A1|01|5m以上"], [3, 2], "会場の値は全期間");
assert.deepEqual(T["loss|01|A1・A1|2|逃げ"], [1, 1]);
assert.deepEqual(T["loss|全国|A1・A1|3|逃げ"], [1, 1]);

// 詰めた値: 軸の直積の順に [n, x]。n=0 は欠け。single は n=x
const packed = {
  vwind: {
    axes: [["A1・A1", "A1・A2"], ["01"]],
    v: [3, 2, 0, 0],
  },
};
assert.deepEqual(unpackCells(packed), { "vwind|A1・A1|01": [3, 2] });
const lossKinds = {
  loss: { axes: [["01"], ["2", "3"]], v: [4, 0], single: true },
};
assert.deepEqual(unpackCells(lossKinds), { "loss|01|2": [4, 4] });
const read = readRaceHint({ meta: {}, kinds: packed, top: {}, wind: {} });
assert.equal(read.loss, null, "内訳を読む前は持たない");

// 一言の集計の末尾は、多い順の1つ目・2つ目の艇の勝ちの数（閉じた形の割合）
assert.deepEqual(
  topLosses({
    "loss|01|A1・A1|2|差し": [5],
    "loss|01|A1・A1|2|抜き": [1],
    "loss|01|A1・A1|3|まくり": [4],
    "loss|01|A1・A1|4|まくり": [2],
  }),
  { "01|A1・A1": [12, 2, "差し", 5, 3, "まくり", 4, 4, "まくり", 2, [6, 4]] },
);

console.log(
  "OK: 龍神ヒントの集計（F 持ちの時点・平均の期間・詰めた値の読み戻し）",
);
