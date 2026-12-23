/**
 * verify-my-before-pending.js - /my の直前情報の部品が「まだ出ていない」を正しく決めるか（src/pure/myBeforePending.js）を守る。
 * 展示タイム・展示進入が1艇でもあれば出ている、行が無い・null・空文字・NaN は出ていない（読み込み中は呼び手が判定する）。
 */
import { hasExhibitionCourse, hasExhibitionTime, isPastDeadline, officialBeforeInfoUrl } from "../../src/pure/myBeforePending.js";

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

check("前の日は締切済、先の日は未到来", isPastDeadline("2026-12-04", "10:45", "2026-12-05", "09:00") && !isPastDeadline("2026-12-06", "10:45", "2026-12-05", "23:00"));
check("今日は締切の時刻ちょうどから締切済（前は未）", !isPastDeadline("2026-12-05", "10:45", "2026-12-05", "10:44") && isPastDeadline("2026-12-05", "10:45:00", "2026-12-05", "10:45"));
check("時刻が読めないときは締切済にしない", !isPastDeadline("2026-12-05", null, "2026-12-05", "23:00") && !isPastDeadline("2026-12-05", "10:45", "2026-12-05", null));
check("公式の直前情報の URL（場は2桁・日付は詰める）", officialBeforeInfoUrl({ date: "2026-12-05", venueCode: 2, raceNo: 1 }) === "https://www.boatrace.jp/owpc/pc/race/beforeinfo?rno=1&jcd=02&hd=20261205" && officialBeforeInfoUrl(null) === null);

if (failures.length > 0) {
  console.error(`\n❌ ${failures.length} 件失敗`);
  process.exit(1);
}
console.log("\n✅ すべて通過");
