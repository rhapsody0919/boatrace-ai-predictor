/**
 * verify-exhibition-start-formation.js - 直前情報のスタート展示の並びの入力（exhibitionStartTimings、src/components/race/startFormation.js）
 *
 * 守るもの:
 *   - 進入（exhibition_course）と展示ST（exhibition_st・exhibition_start_flag）を艇番でつなぎ、進入コースの順に並ぶ
 *   - F は正の数のまま isFlying（結果の絵と同じ F.06 の形）、L は ST なしの出遅れ
 *   - 欠場（is_absent）は一番下に並べ、行を消さない
 *   - 一部の艇だけ進入・展示ST が取れた途中の並び、何も取れていないときは出さない（null）
 *   - 前付けは結果の絵と同じ判定（枠なりより内側に入った艇）
 *
 * 実行: node scripts/maintenance/verify-exhibition-start-formation.js
 */
import {
  exhibitionStartTimings,
  startFormationRows,
} from "../../src/components/race/startFormation.js";

let failures = 0;
const check = (label, pass, detail = "") => {
  if (pass) console.log(`✅ ${label}`);
  else {
    failures++;
    console.error(`❌ ${label}${detail ? ` (${detail})` : ""}`);
  }
};
const BOATS = [1, 2, 3, 4, 5, 6];
const mm = (courses, absent = []) =>
  courses.map((c, i) => ({ boat_number: i + 1, exhibition_course: c, is_absent: absent.includes(i + 1) }));
const st = (vals, flags = {}) =>
  vals.map((v, i) => ({ boat_number: i + 1, exhibition_st: v, exhibition_start_flag: flags[i + 1] ?? null }));
const brief = (rows) =>
  rows
    .map((r) => `${r.absent ? "欠" : r.course}:${r.boat}${r.flying ? "F" : ""}${r.late ? "L" : ""}${r.mae ? "前" : ""}${r.st ?? "-"}`)
    .join(" ");

{
  const rows = startFormationRows(
    exhibitionStartTimings(mm([1, 2, 3, 4, 5, 6]), st([0.06, 0.07, 0.04, 0.03, 0.06, 0.33], { 1: "F", 5: "F" }), BOATS),
  );
  const got = brief(rows);
  check("枠なり・F 2艇: コース順、F は正の数のまま F", got === "1:1F0.06 2:20.07 3:30.04 4:40.03 5:5F0.06 6:60.33", got);
  check("最速は F を除いた一番早い艇（4号艇）", rows.find((r) => r.fastest)?.boat === 4);
}
{
  const rows = startFormationRows(
    exhibitionStartTimings(mm([1, 2, 3, 5, 6, 4]), st(["0.12", "0.14", "0.17", "0.13", "0.01", null], { 6: "L" }), BOATS),
  );
  const got = brief(rows);
  check("6号艇が4コースへ前付け・L は ST なし", got === "1:10.12 2:20.14 3:30.17 4:6L前- 5:40.13 6:50.01", got);
}
{
  const rows = startFormationRows(
    exhibitionStartTimings(mm([1, 2, 3, 4, null, 5], [5]), st([0.1, 0.11, 0.12, 0.13, null, 0.15]), BOATS),
  );
  const got = brief(rows);
  check("欠場の5号艇は一番下、6号艇の5コースは前付けにしない", got === "1:10.1 2:20.11 3:30.12 4:40.13 5:60.15 欠:5-", got);
}
check(
  "一部の艇だけ進入が取れた途中は出さない",
  exhibitionStartTimings(mm([1, 2, 3, null, null, null]), st([0.1, 0.11, 0.12, null, null, null]), BOATS) === null,
);
check(
  "進入は揃っても展示ST が一部の艇だけなら出さない",
  exhibitionStartTimings(mm([1, 2, 3, 4, 5, 6]), st([0.1, 0.11, 0.12, null, 0.14, 0.15]), BOATS) === null,
);
check("展示の前（行が無い）は出さない", exhibitionStartTimings(null, null, BOATS) === null);
check("全艇が欠場なら出さない", exhibitionStartTimings(mm([null, null, null, null, null, null], BOATS), [], BOATS) === null);

if (failures > 0) {
  console.error(`\n${failures}件の失敗`);
  process.exit(1);
}
console.log("\n全ての検証に成功しました");
