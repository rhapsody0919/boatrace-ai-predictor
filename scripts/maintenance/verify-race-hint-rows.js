/**
 * verify-race-hint-rows.js - 龍神ヒントの集計が1レースの行を読み違えない: F の判定（過去の取り込みと本体で違う）・モーターの入れ替え直後を使わない（BOA-1814）
 *
 * 小さい行を作って rows.mjs の関数を呼んで見る。DB には接続しない。
 */
import assert from "node:assert/strict";
import {
  isFull,
  motorDiff,
  motorSwaps,
  parseRace,
  windBand,
  windDir,
} from "../analysis/race-hint/rows.mjs";

// 艇番:登番:級:コース:着:ST:FかL:モーター2連率
const line = (date, { st = "0.15", fl = 0, motors = [], course6 = 6 } = {}) =>
  `${date}-01-01|${[1, 2, 3, 4, 5, 6]
    .map((no) =>
      [
        no,
        1000 + no,
        "A1",
        no === 6 ? course6 : no,
        no,
        no === 1 ? st : "0.15",
        no === 1 ? fl : 0,
        motors[no - 1] ?? "30",
      ].join(":"),
    )
    .join(",")}|北|3|逃げ`;
const boat1 = (date, opts) => parseRace(line(date, opts)).b[0];

// 過去の取り込みの F は負の ST、本体は印と正の ST。出遅れ（大きい ST）は F でない
assert.equal(boat1("2025-12-02", { st: "-0.02", fl: 1 }).f, true);
assert.equal(boat1("2025-12-02", { st: "0.02", fl: 1 }).f, false);
assert.equal(boat1("2025-12-03", { st: "0.02", fl: 1 }).f, true);
assert.equal(boat1("2025-12-03", { st: "1.20", fl: 1 }).f, false);
assert.equal(boat1("2025-12-03", { st: "", fl: 1 }).f, false);
// F・出遅れの ST は平均に入れない
assert.equal(boat1("2025-12-03", { st: "0.02", fl: 1 }).st, null);
assert.equal(boat1("2025-12-03", { st: "0.12" }).st, 0.12);

assert.equal(isFull(parseRace(line("2026-01-01"))), true);
assert.equal(
  isFull(parseRace(line("2026-01-01", { course6: 5 }))),
  false,
  "進入が6つそろわない",
);
assert.equal(
  isFull(parseRace(line("2026-01-01", { course6: 0 }))),
  false,
  "進入が分からない艇がある",
);

assert.deepEqual([2, 3, 4, 5, null].map(windBand), [
  "0〜2m",
  "3〜4m",
  "3〜4m",
  "5m以上",
  null,
]);
assert.equal(
  windDir(parseRace(line("2026-01-01"))),
  null,
  "5m未満は向きを数えない",
);

// 入れ替え直後は 0.00 でも空でも入れ替えとみなし、90日は機の値を使わない
for (const blank of ["0.00", ""]) {
  const races = [
    line("2026-01-01", { motors: Array(6).fill(blank) }),
    line("2026-03-31"),
    line("2026-04-01"),
  ].map(parseRace);
  const swaps = motorSwaps(races);
  assert.equal(swaps["01"]?.[0].from, "2026-01-01", `空の印「${blank}」`);
  assert.equal(motorDiff(races[1], swaps), null, "90日より前は使わない");
  assert.ok(motorDiff(races[2], swaps), "90日たてば使う");
}
// 他の5艇の平均との差。欠けがある時は出さない
const diff = motorDiff(
  parseRace(
    line("2026-04-01", { motors: ["40", "30", "30", "30", "30", "30"] }),
  ),
  {},
);
assert.deepEqual(diff, [10, -2, -2, -2, -2, -2]);
assert.equal(
  motorDiff(
    parseRace(
      line("2026-04-01", { motors: ["", "30", "30", "30", "30", "30"] }),
    ),
    {},
  ),
  null,
);

console.log(
  "OK: 龍神ヒントの集計の行の読み方（F・進入・風・モーターの入れ替え）",
);
