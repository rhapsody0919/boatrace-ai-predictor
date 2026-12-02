/**
 * 新規コホートの D1・D7（scripts/lib/growth/cohortRetention.js）が1日ずつのコホートで初回の日から数え、成熟していない日を分子・分母の両方から外して週に集め、再来の端末（visitDay.js の returningDevicesByDay）が active_days_7d≥2 だけを数えることを守る。
 * API・ファイルには触れない（メモリの行）。
 */
import { cohortDates, cohortRequest, toCohortDays, weekStart, weeklyRetention } from "../lib/growth/cohortRetention.js";
import { returningDevicesByDay } from "../lib/growth/visitDay.js";

const failures = [];
let checked = 0;
const check = (name, ok, detail = "") => {
  checked += 1;
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 1. コホートの日: 最後は lastDate の前日、cohortDays 日
const dates = cohortDates("2026-11-29", 14);
check("14日", dates.length === 14);
check("最後は lastDate の前日", dates.at(-1) === "2026-11-28", dates.at(-1));
check("最初", dates[0] === "2026-11-15", dates[0]);

// 2. 要求: 1日ずつのコホート・DAILY・7日まで・dateRanges を付けない
const req = cohortRequest(["2026-11-27", "2026-11-28"]);
check("コホートは1日ずつ", req.cohortSpec.cohorts.every((c) => c.dateRange.startDate === c.dateRange.endDate && c.dimension === "firstSessionDate"));
check("DAILY で 7日目まで", req.cohortSpec.cohortsRange.granularity === "DAILY" && req.cohortSpec.cohortsRange.endOffset === 7);
check("dateRanges を付けない（cohortSpec と併用できない）", !("dateRanges" in req));

// 3. 日ごと: 返らない N 日目は0、成熟していない N 日目は null、頼んでいないコホートは投げる
const row = (cohort, nth, active, total) => ({ cohort, cohortNthDay: nth, cohortActiveUsers: active, cohortTotalUsers: total });
const days = toCohortDays(
  [row("2026-11-20", "0000", 10, 10), row("2026-11-20", "0001", 3, 10), row("2026-11-20", "0007", 1, 10), row("2026-11-27", "0000", 4, 4)],
  ["2026-11-20", "2026-11-21", "2026-11-27", "2026-11-28"],
  "2026-11-28",
);
check("D1・D7 を N 日目から", eq(days[0], { date: "2026-11-20", new_users: 10, d1_users: 3, d7_users: 1 }), JSON.stringify(days[0]));
check("行の無いコホートは0人", eq(days[1], { date: "2026-11-21", new_users: 0, d1_users: 0, d7_users: 0 }), JSON.stringify(days[1]));
check("返らない D1 は0、D7 は未成熟で null", days[2].d1_users === 0 && days[2].d7_users === null, JSON.stringify(days[2]));
check("lastDate 当日のコホートは D1 も null", days[3].d1_users === null);
let threw = false;
try {
  toCohortDays([row("2026-01-01", "0000", 1, 1)], ["2026-11-20"], "2026-11-28");
} catch {
  threw = true;
}
check("頼んでいないコホートは投げる", threw);

// 4. 週: 月曜始まり、成熟した日だけで分子と分母をそろえる
check("日曜は前の月曜の週", weekStart("2026-11-29") === "2026-11-23");
check("月曜はその日", weekStart("2026-11-23") === "2026-11-23");
const week = (date, n, d1, d7) => ({ date, new_users: n, d1_users: d1, d7_users: d7 });
const weeks = weeklyRetention([
  week("2026-11-16", 10, 2, 1), week("2026-11-17", 10, 2, 1), week("2026-11-18", 10, 2, 1), week("2026-11-19", 10, 2, 1),
  week("2026-11-20", 10, 2, 1), week("2026-11-21", 10, 2, 1), week("2026-11-22", 10, 2, 1),
  week("2026-11-23", 10, 5, null), week("2026-11-24", 30, 3, null), week("2026-11-25", 100, null, null),
]);
check("週は2つ", weeks.length === 2);
check("揃った週の D7 は complete", weeks[0].d7_complete && weeks[0].d7_rate === 0.1 && weeks[0].d1_rate === 0.2, JSON.stringify(weeks[0]));
const w2 = weeks[1];
check("未成熟の日は分母からも外す", w2.d1_days === 2 && w2.d1_new_users === 40 && w2.d1_rate === 8 / 40, JSON.stringify(w2));
check("D7 の成熟した日が無ければ率は null", w2.d7_days === 0 && w2.d7_rate === null && !w2.d7_complete);
check("新規の人数は週の全部の日", w2.new_users === 140);

// 5. 再来の端末: active_days_7d≥2 だけ、null は unknown に分ける
const ret = returningDevicesByDay([
  { date: "2026-11-29", active_days_7d: 1, devices: 50, full_7d: true },
  { date: "2026-11-29", active_days_7d: 2, devices: 7, full_7d: true },
  { date: "2026-11-29", active_days_7d: 7, devices: 3, full_7d: true },
  { date: "2026-11-29", active_days_7d: null, devices: 1, full_7d: true },
  { date: "2026-11-27", active_days_7d: 3, devices: 4, full_7d: false },
]);
check("日付の順", eq(ret.map((r) => r.date), ["2026-11-27", "2026-11-29"]));
check("≥2 だけを数える", ret[1].returning_devices === 10 && ret[1].devices === 61 && ret[1].unknown_devices === 1, JSON.stringify(ret[1]));
check("full_7d を引き継ぐ", ret[0].full_7d === false && ret[1].full_7d === true);

if (failures.length) {
  console.error(`verify-cohort-retention: ${failures.length}/${checked} 件の失敗`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`verify-cohort-retention: ${checked} 件 OK`);
