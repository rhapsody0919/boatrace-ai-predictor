#!/usr/bin/env node
// 津 2026-10-10〜12 のバトルトーナメントを選手の集計で G1 の点で数える（公式の期別成績の勝率に合わせる。2027年前期で47人が 0.03〜0.05 低かった）
// - 規則 tsu-2026-battle は会場（9）と日付だけで当て、main のレースごとの題（予選・準優勝戦等）でも節の3日を1つの組にする
// - 前後の日・別の会場・唐津 2022 の同じ題の節は当てない（唐津 2024 の規則は今のまま）
// - 補正は節の全レースを G1 にし、種別（series_kind）は直さない
// - 勝率は G1 の点（11/9/7/5/3/2）で数え、一般の点との差は1走ごとに1点
// 外部接続なし（純関数だけ）
import assert from "node:assert/strict";
import { gradeOverridesOf, specialSeriesGroups } from "../lib/racerCareerSeries.js";
import { careerWinRate } from "../../src/pure/racerCareerStats.js";

// 1. 節の見つけ方: main は race_conditions.race_title（レースごとの題）が先に来る
const groups = specialSeriesGroups([
  { venue_code: 9, race_date: "2026-10-09", title: "一般戦" },
  { venue_code: 9, race_date: "2026-10-10", title: "予選" },
  { venue_code: 9, race_date: "2026-10-10", title: "ファン感謝３Ｄａｙｓボートレースバトルトーナメント" },
  { venue_code: 9, race_date: "2026-10-11", title: "準々決勝" },
  { venue_code: 9, race_date: "2026-10-12", title: "優勝戦" },
  { venue_code: 9, race_date: "2026-10-13", title: "一般戦" },
  { venue_code: 23, race_date: "2026-10-10", title: "一般戦" },
  { venue_code: 23, race_date: "2022-01-08", title: "ファン感謝3daysボートレースバトルトーナメント" },
  { venue_code: 23, race_date: "2024-10-12", title: "ファン感謝3Daysボートレースバトルトーナメント" },
]);
assert.deepEqual(
  groups.map((g) => [g.rule.id, g.venueDays]),
  [
    ["tsu-2026-battle", ["2026-10-10-09", "2026-10-11-09", "2026-10-12-09"]],
    ["karatsu-2024-battle", ["2024-10-12-23"]],
  ],
  "津の3日が1つの組、前後の日・唐津 2022・唐津の同じ日の一般戦は当てない",
);

// 2. 補正: 節の全レースを G1、種別は直さない（null）
const race = (day, n) => ({
  race_id: `2026-10-${day}-09-${String(n).padStart(2, "0")}`,
  race_number: n,
  stage: n === 12 && day === 12 ? "優勝戦" : "予選",
  racer_ids: [1, 2, 3, 4, 5, 6],
});
const tsu = groups.filter((g) => g.rule.id === "tsu-2026-battle");
const ov = gradeOverridesOf(tsu, [race(10, 1), race(11, 7), race(12, 12), { ...race(13, 1), race_id: "2026-10-13-09-01" }]);
assert.deepEqual(ov.raceIds, ["2026-10-10-09-01", "2026-10-11-09-07", "2026-10-12-09-12"]);
assert.deepEqual(ov.grades, ["G1", "G1", "G1"]);
assert.deepEqual(ov.seriesKinds, [null, null, null]);

// 3. 勝率: この節の6走を G1 で数えると、一般で数えたときより 6点（1走1点）多い
const row = (grade, finish_raw) => ({ grade, stage: "予選", finish_raw });
const other = ["01", "03", "04", "06", "02", "05"].map((f) => row("ippan", f)); // 31点
const battle = ["02", "04", "05", "06", "03", "01"];
const asIppan = careerWinRate([...other, ...battle.map((f) => row("ippan", f))]); // 62 / 12
const asG1 = careerWinRate([...other, ...battle.map((f) => row("G1", f))]); // 68 / 12
assert.equal(asIppan, 5.17);
assert.equal(asG1, 5.67);

console.log("verify-racer-career-tsu-battle: OK");
