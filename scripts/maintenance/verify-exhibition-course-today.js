#!/usr/bin/env node
/**
 * 枠別情報タブの ST考察・本日の想定コースが、展示進入が出た後は艇番でなく展示進入のコースを使うこと（todayCourseOf）の検査。DB 接続は不要。
 *
 * 守ること: 展示進入が 1〜6 で入っていればそのコース（assumed=false）。展示の前（行なし・値なし）・欠場・範囲外の値は艇番（assumed=true）。
 * 文字列の値（DB の numeric）も数にする。思考アシストの courseByBoatOf と同じ結果になる（展示進入があるとき）
 */
import { todayCourseOf } from "../../src/pure/exhibitionCourse.js";
import { courseByBoatOf } from "../../src/pure/predictionAssistState.js";

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok || !detail ? "" : `: ${detail}`}`);
  if (!ok) failed += 1;
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 前付け: 4号艇が2コース、2・3号艇が外へ
const rows = [
  { boat_number: 1, exhibition_course: 1 },
  { boat_number: 2, exhibition_course: 3 },
  { boat_number: 3, exhibition_course: "4" },
  { boat_number: 4, exhibition_course: 2 },
  { boat_number: 5, exhibition_course: 5 },
  { boat_number: 6, exhibition_course: 6, is_absent: true },
];
check("前付けの艇は展示進入のコース（4号艇→2コース）", eq(todayCourseOf(rows, 4), { course: 2, assumed: false }));
check("文字列の値も数にする（3号艇→4コース）", eq(todayCourseOf(rows, 3), { course: 4, assumed: false }));
check("枠なりの艇も assumed=false", eq(todayCourseOf(rows, 1), { course: 1, assumed: false }));
check("欠場の艇は艇番（assumed）", eq(todayCourseOf(rows, 6), { course: 6, assumed: true }));
check("展示の前（行なし）は艇番", eq(todayCourseOf([], 3), { course: 3, assumed: true }));
check("取得中・失敗（null）は艇番", eq(todayCourseOf(null, 2), { course: 2, assumed: true }));
check("値が null の艇は艇番", eq(todayCourseOf([{ boat_number: 2, exhibition_course: null }], 2), { course: 2, assumed: true }));
check("範囲外（0・7・小数）は艇番", [0, 7, 2.5].every((c) => todayCourseOf([{ boat_number: 2, exhibition_course: c }], 2).assumed));
const assist = courseByBoatOf(rows.filter((r) => !r.is_absent));
check(
  "思考アシストの展示コースと同じ（欠場でない艇）",
  [1, 2, 3, 4, 5].every((b) => todayCourseOf(rows, b).course === Number(assist[b - 1])),
);
process.exit(failed ? 1 : 0);
