#!/usr/bin/env node
// バトルトーナメントの各大会（BATTLE_TOURNAMENTS）を選手の集計で G1 の点で数える（公式の期別成績の勝率に合わせる。2027年前期で津 2026 の出場者47人が 0.03〜0.05 低かった）
// - 規則 battle-tournament は題に「バトルトーナメント」を含み、一覧の会場で優勝戦の日の前後2日の窓に入る開催日だけに当たる
// - 窓の外・別の会場・題の違う節・一覧に無い年（唐津 2022 の架空の節）は当てない。唐津 2024 は今の規則 karatsu-2024-battle のまま
// - 補正は節の全レースを G1 にし、種別（series_kind）は直さない
// - 勝率は G1 の点（11/9/7/5/3/2）で数え、一般の点との差は1走ごとに1点
// 外部接続なし（純関数だけ）
import assert from "node:assert/strict";
import { BATTLE_TOURNAMENTS, gradeOverridesOf, specialSeriesGroups } from "../lib/racerCareerSeries.js";
import { careerWinRate } from "../../src/pure/racerCareerStats.js";

const BT = "ファン感謝３Ｄａｙｓボートレースバトルトーナメント";

// 0. 一覧: 会場コードは 1〜24、優勝戦の日は重ならず昇順
for (const e of BATTLE_TOURNAMENTS) assert.ok(e.venueCode >= 1 && e.venueCode <= 24, JSON.stringify(e));
assert.deepEqual(
  BATTLE_TOURNAMENTS.map((e) => e.finalDate),
  [...BATTLE_TOURNAMENTS.map((e) => e.finalDate)].sort(),
);

// 1. 節の見つけ方（main は開催名がレースごとに来るので、同じ日が何度来ても1日）
const groups = specialSeriesGroups([
  { venue_code: 9, race_date: "2026-10-09", title: "一般戦" }, // 前の節
  { venue_code: 9, race_date: "2026-10-10", title: BT },
  { venue_code: 9, race_date: "2026-10-10", title: BT },
  { venue_code: 9, race_date: "2026-10-11", title: BT },
  { venue_code: 9, race_date: "2026-10-12", title: BT },
  { venue_code: 9, race_date: "2026-10-15", title: BT }, // 窓の外（優勝戦の日＋3）
  { venue_code: 23, race_date: "2026-10-10", title: BT }, // 一覧に無い会場
  { venue_code: 10, race_date: "2025-10-11", title: "ファン感謝3Daysボートレースバトルトーナメント" }, // kb の三国
  { venue_code: 10, race_date: "2025-10-13", title: "ファン感謝3Daysボートレースバトルトーナメント" },
  { venue_code: 20, race_date: "2022-10-08", title: "ファン感謝3Daysボートレースバトルトーナメント" }, // kb の若松
  { venue_code: 23, race_date: "2022-01-08", title: "ファン感謝3daysボートレースバトルトーナメント" }, // 一覧に無い年
  { venue_code: 23, race_date: "2024-10-12", title: "ファン感謝3Daysボートレースバトルトーナメント" },
]);
assert.deepEqual(
  groups.map((g) => [g.rule.id, g.venueDays]),
  [
    ["battle-tournament", ["2026-10-10-09", "2026-10-11-09", "2026-10-12-09"]],
    ["battle-tournament", ["2025-10-11-10", "2025-10-13-10"]],
    ["battle-tournament", ["2022-10-08-20"]],
    ["karatsu-2024-battle", ["2024-10-12-23"]],
  ],
  "大会の窓の中だけを当て、会場ごとに1つの組にする",
);

// 2. 補正: 節の全レースを G1、種別は直さない（null）
const race = (day, n) => ({
  race_id: `2026-10-${day}-09-${String(n).padStart(2, "0")}`,
  race_number: n,
  stage: n === 12 && day === 12 ? "優勝戦" : "予選",
  racer_ids: [1, 2, 3, 4, 5, 6],
});
const tsu = groups.filter((g) => g.venueDays[0] === "2026-10-10-09");
const ov = gradeOverridesOf(tsu, [race(10, 1), race(11, 7), race(12, 12), race(13, 1)]);
assert.deepEqual(ov.raceIds, ["2026-10-10-09-01", "2026-10-11-09-07", "2026-10-12-09-12"]);
assert.deepEqual(ov.grades, ["G1", "G1", "G1"]);
assert.deepEqual(ov.seriesKinds, [null, null, null]);

// 3. 勝率: この節の6走を G1 で数えると、一般で数えたときより 6点（1走1点）多い
const row = (grade, finish_raw) => ({ grade, stage: "予選", finish_raw });
const other = ["01", "03", "04", "06", "02", "05"].map((f) => row("ippan", f)); // 31点
const battle = ["02", "04", "05", "06", "03", "01"];
assert.equal(careerWinRate([...other, ...battle.map((f) => row("ippan", f))]), 5.17); // 62 / 12
assert.equal(careerWinRate([...other, ...battle.map((f) => row("G1", f))]), 5.67); // 68 / 12

console.log("verify-racer-career-battle-tournament: OK");
