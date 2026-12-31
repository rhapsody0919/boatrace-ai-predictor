/**
 * verify-race-hint-loss.js - 龍神ヒントの「①が負けた時」: 差が偶然の幅を超えない時に1つだけ名指さない・内訳を艇番の順で全部返す（BOA-1814）
 *
 * 小さい集計を作って src/pure/raceHintLoss.js を呼んで見る。
 */
import assert from "node:assert/strict";
import { lossLine, zWithin } from "../../src/pure/raceHintLoss.js";

const input = {
  venue: "06",
  venueName: "浜名湖",
  boats: [{ grade: "A1" }, { grade: "A2" }],
};
// counts は { "艇番|決まり手": 回数 }。上位3つと内訳を JSON と同じ形にする
const lineOf = (at, counts, total) => {
  const rows = Object.entries(counts).map(([k, n]) => {
    const [boat, way] = k.split("|");
    return [Number(boat), way, n];
  });
  const all = total ?? rows.reduce((sum, r) => sum + r[2], 0);
  const top = [...rows].sort((a, b) => b[2] - a[2]).slice(0, 3);
  const loss = Object.fromEntries(
    Object.entries(counts).map(([k, n]) => [`loss|${at}|A1・A2|${k}`, [n, n]]),
  );
  // 末尾は、多い順の1つ目・2つ目の艇の勝ちの数
  const wins = top
    .slice(0, 2)
    .map(([boat]) =>
      rows.filter((r) => r[0] === boat).reduce((sum, r) => sum + r[2], 0),
    );
  return lossLine(input, {
    top: { [`${at}|A1・A2`]: [all, ...top.flat(), wins] },
    loss,
  });
};

// 同じ母数の中の2つの割合の差（50 対 30、母数 100 で z は約 2.3）
assert.ok(Math.abs(zWithin(50, 30, 100) - 2.294) < 0.01);

const clear = lineOf("06", { "3|まくり": 50, "2|差し": 30, "4|まくり": 20 });
assert.equal(clear.text, "浜名湖で①が負けた時は、③のまくりが多かった");
assert.deepEqual(clear.boats, [3]);
assert.equal(clear.shown.length, 1);
assert.equal(clear.basis, "①がA1・②がA2のレース");
assert.equal(clear.countText, "浜名湖 / ①A1・②A2のレース / ①負け / 100レース");

// 届かない時は2つ並べる。回数が多い③を先に書かず、艇番の順
const near = lineOf("06", {
  "3|まくり差し": 45,
  "2|差し": 40,
  "4|まくり": 15,
});
// 3番手も1番手と偶然の幅の中なら出さない
assert.equal(
  lineOf("06", { "3|まくり差し": 40, "2|差し": 35, "4|まくり": 30 }),
  null,
);
assert.equal(
  lineOf("06", { "2|逃げ": 80, "3|まくり": 30 }).text,
  "浜名湖で①が負けた時は、1コースを取った②の逃げが多かった",
);
assert.equal(
  near.text,
  "浜名湖で①が負けた時は、②の差しと③のまくり差しが多かった",
);
assert.equal(
  lineOf("06", { "4|まくり": 45, "3|まくり": 40, "2|差し": 15 }).text,
  "浜名湖で①が負けた時は、③と④のまくりが多かった",
);
assert.deepEqual(near.boats, [2, 3]);
assert.deepEqual(
  near.shown.map((r) => [r.label, r.rate]),
  [
    ["②の差し", 0.4],
    ["③のまくり差し", 0.45],
  ],
);

// 閉じた形は艇ごとに1行: その艇の勝ちの割合（全部の決まり手）と、名指した決まり手の割合
assert.deepEqual(clear.winners, [
  {
    boat: 3,
    label: "③の勝ち",
    rate: 0.5,
    ways: [{ way: "まくり", rate: 0.5 }],
  },
]);
const sameBoat = lineOf("06", {
  "3|まくり": 45,
  "3|まくり差し": 40,
  "2|差し": 15,
});
assert.deepEqual(sameBoat.winners, [
  {
    boat: 3,
    label: "③の勝ち",
    rate: 0.85,
    ways: [
      { way: "まくり", rate: 0.45 },
      { way: "まくり差し", rate: 0.4 },
    ],
  },
]);
assert.deepEqual(
  near.winners.map((w) => [w.label, w.rate]),
  [
    ["②の勝ち", 0.4],
    ["③の勝ち", 0.45],
  ],
);

// 同じ艇の2つは、艇番を1回だけ言う
assert.equal(
  lineOf("06", { "3|まくり": 45, "3|まくり差し": 40, "2|差し": 15 }).text,
  "浜名湖で①が負けた時は、③のまくりとまくり差しが多かった",
);

// 内訳は全部の行を、艇番と決まり手の決まった順で
const all = lineOf("06", {
  "4|まくり": 10,
  "2|抜き": 20,
  "3|まくり": 60,
  "2|差し": 10,
});
assert.deepEqual(
  all.breakdown.map((r) => r.label),
  ["②の差し", "②の抜き", "③のまくり", "④のまくり"],
);

// 会場の負けたレースが少なければ全国。全国も少なければ出さない
assert.equal(lineOf("06", { "2|差し": 30, "3|まくり": 20 }), null);
assert.equal(
  lineOf("全国", { "2|差し": 500, "3|まくり": 100 }).text,
  "全国では、①が負けた時は②の差しが多かった",
);

console.log(
  "OK: 龍神ヒントの①が負けた時（名指しの線・並べる順・内訳・母数の呼び方）",
);
