/**
 * 再訪の基準値の取得（scripts/lib/growth/visitDay.js）が、visit_day だけを active_days_7d 別に日ごとに取り、送り始め（2026-11-22）より前を取らず、直近7日が揃う日（2026-11-28 以降）に印を付け、台帳を日ごとに置き換えて再実行で二重にならないことを守る。
 * API・ファイルには触れない（メモリの行）。
 */
import { VISIT_DAY, mergeLedger, toVisitDayRows, visitDayQuery, visitDayWindow } from "../lib/growth/visitDay.js";

const failures = [];
let checked = 0;
const check = (name, ok, detail = "") => {
  checked += 1;
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 1. 要求: visit_day だけ、[date, active_days_7d]
const q = visitDayQuery();
check("次元は date と active_days_7d", eq(q.dimensions, ["date", "customEvent:active_days_7d"]), JSON.stringify(q.dimensions));
check("visit_day だけに絞る", q.dimensionFilter.filter.fieldName === "eventName" && q.dimensionFilter.filter.stringFilter.value === "visit_day");

// 2. 窓: 送り始めより前は取らない。末日が始まりより前なら取らない
check("始まりを送り始めに寄せる", eq(visitDayWindow("2026-10-01", "2026-11-28"), { name: "visit_day", startDate: "2026-11-22", endDate: "2026-11-28" }));
check("始まりが後ならそのまま", visitDayWindow("2026-11-25", "2026-12-20").startDate === "2026-11-25");
check("取る日が無ければ null", visitDayWindow("2026-10-01", "2026-11-21") === null);

// 3. 行: 日付の形・1〜7 以外は null・揃う日の印
const rows = toVisitDayRows([
  { date: "20261127", [VISIT_DAY.dimension]: "6", eventCount: 3, totalUsers: 3 },
  { date: "20261128", [VISIT_DAY.dimension]: "7", eventCount: 2, totalUsers: 2 },
  { date: "20261128", [VISIT_DAY.dimension]: "(not set)", eventCount: 1, totalUsers: 1 },
]);
check("日付は YYYY-MM-DD", rows[0].date === "2026-11-27");
check("active_days_7d は数", rows[1].active_days_7d === 7);
check("(not set) は null で残す（黙って捨てない）", rows[2].active_days_7d === null && rows[2].devices === 1);
check("11/28 より前は揃っていない印", rows[0].full_7d === false && rows[1].full_7d === true);

// 4. 台帳: 窓の日は置き換え、窓の外は残す。同じ取得を2回重ねても同じ
const old = [
  { date: "2026-11-22", active_days_7d: 1, devices: 9, users: 9, full_7d: false },
  { date: "2026-11-27", active_days_7d: 6, devices: 99, users: 99, full_7d: false },
  { date: "2026-11-27", active_days_7d: 5, devices: 1, users: 1, full_7d: false },
];
const w = { startDate: "2026-11-27", endDate: "2026-11-28" };
const once = mergeLedger(old, rows, w);
check("窓の外の日は残す", once.some((r) => r.date === "2026-11-22" && r.devices === 9));
check("窓の日の古い行は消える（取り直しで差し替え）", !once.some((r) => r.devices === 99) && !once.some((r) => r.date === "2026-11-27" && r.active_days_7d === 5));
check("行の数", once.length === 4, String(once.length));
check("再実行で二重にならない", eq(mergeLedger(once, rows, w), once));
check("日付・日数の順で、(not set) は最後", eq(once.map((r) => `${r.date}:${r.active_days_7d}`), ["2026-11-22:1", "2026-11-27:6", "2026-11-28:7", "2026-11-28:null"]), JSON.stringify(once.map((r) => `${r.date}:${r.active_days_7d}`)));

if (failures.length > 0) {
  console.error(`verify-ga4-visit-day: ${failures.length}/${checked} 件が落ちた\n${failures.join("\n")}`);
  process.exit(1);
}
console.log(`verify-ga4-visit-day: ${checked} 件 OK`);
