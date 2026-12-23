/**
 * verify-my-before-pending.js - /my の直前情報の部品が「まだ出ていない」を正しく決めるか（src/pure/myBeforePending.js）を守る。
 * 展示タイム・展示進入が1艇でもあれば出ている、行が無い・null・空文字・NaN は出ていない（読み込み中は呼び手が判定する）。
 */
import { hasExhibitionCourse, hasExhibitionTime } from "../../src/pure/myBeforePending.js";

const failures = [];
const check = (label, ok) => {
  console.log(`${ok ? "✅" : "❌"} ${label}`);
  if (!ok) failures.push(label);
};

check("行が無い（undefined・null・空）は展示タイムも進入も出ていない",
  [undefined, null, []].every((v) => !hasExhibitionTime(v) && !hasExhibitionCourse(v)));
check("体重・調整重量だけで展示タイムが null の行は、展示が出ていない（展示前から行はある）",
  !hasExhibitionTime([{ boat_number: 1, today_weight: 52.5, exhibition_time: null }]));
check("展示タイムが1艇でもあれば出ている（文字の数も可）",
  hasExhibitionTime([{ exhibition_time: null }, { exhibition_time: "6.78" }]) && hasExhibitionTime([{ exhibition_time: 6.78 }]));
check("空文字・NaN の文字は出ていない", !hasExhibitionTime([{ exhibition_time: "" }, { exhibition_time: "x" }]));
check("展示進入が1艇でもあれば出ている。展示タイムとは別に数える",
  hasExhibitionCourse([{ exhibition_course: 2 }]) && !hasExhibitionCourse([{ exhibition_time: 6.7, exhibition_course: null }]));

if (failures.length > 0) {
  console.error(`\n❌ ${failures.length} 件失敗`);
  process.exit(1);
}
console.log("\n✅ すべて通過");
