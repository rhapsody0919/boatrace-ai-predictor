#!/usr/bin/env node
/**
 * モーターの部品交換の履歴が、判定語でなく交換の前と後の展示タイムの平均と日数を返すことを守る（plan.md §14、部品 R-143・T-17）。
 *
 * 画面（MotorConditionDrillSections の PartsHistorySection）は「交換後に展示タイム改善／悪化」の札と緑・赤をやめ、
 * 「展示 前N日 x.xx → 後N日 y.yy（差）」を出す。その値の元の getMotorPartsHistory を偽の supabase の上で呼び、
 * 前後の平均・日数が入ること、片側が無い交換（前日の交換等）は平均が null になることを確かめる。
 * 窓は交換の日と暦の日が続いた日（同じ節・同じ選手）だけ。前の節の日を混ぜない（ファン評価 12/07 B2-1）。
 */
import {
  createFakeSupabase,
  installLocalStorage,
  registerFakeServiceSupabase,
  setFakeSupabase,
} from "./verifyData/fakeServiceSupabase.js";
import { M, V, ent, race, resultOf, makeWorld } from "./verifyData/motor-window-generation.js";

registerFakeServiceSupabase();
const say = console.log.bind(console);
const failures = [];
const check = (label, ok) => {
  say(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures.push(label);
};
const quiet = () => {};
console.error = console.warn = quiet;

const fake = setFakeSupabase(createFakeSupabase({}, { scramble: true, project: true }));
installLocalStorage({ inspectable: true });

const { getTodayJST } = await import("../../src/utils/dateUtils.js");
const { clearCache } = await import("../../src/services/core.js");
const { getMotorPartsHistory } = await import("../../src/services/motorQueries6.js");

const addDays = (ymd, n) =>
  new Date(new Date(`${ymd}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
const T = getTodayJST();
const day = (n) => addDays(T, n);
const rid = (n, no, venue = V) =>
  `${day(n)}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`;

// 共通の世界は交換の日（-20日）の前後が別の節なので、同じ節の前後の日（-22・-21・-19 日）を足す
const base = makeWorld(day, rid).world();
const extra = [
  [rid(-22, 2), 6.9],
  [rid(-21, 2), 6.84],
  [rid(-19, 2), 6.6],
];
clearCache();
fake.reset({
  ...base,
  races: [...base.races, ...extra.map(([id]) => race(id))],
  race_entries: [...base.race_entries, ...extra.map(([id]) => ent(id, 2, 12, { global_2rate: 60, motor_2rate: 42, motor_3rate: 62 }))],
  race_results: [...base.race_results, ...extra.map(([id]) => resultOf(id, [1, 2, 3, 4, 5, 6]))],
  exhibition_data: [
    ...base.exhibition_data,
    ...extra.map(([id, time]) => ({ race_id: id, boat_number: 2, exhibition_time: time, propeller_change: false, parts_changed: null })),
  ],
});
const { events } = await getMotorPartsHistory(V, M, 90);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const both = events.filter((e) => e.interpretation !== null);
check(
  "前後の両方に展示がある交換は、前後の展示タイムの平均と日数（1以上・3以下）を返す",
  both.length > 0 &&
    both.every(
      (e) =>
        isNum(e.exhibitionBefore) &&
        isNum(e.exhibitionAfter) &&
        e.exhibitionBeforeDays >= 1 &&
        e.exhibitionBeforeDays <= 3 &&
        e.exhibitionAfterDays >= 1 &&
        e.exhibitionAfterDays <= 3,
    ),
);
const mid = events.find((e) => e.date === day(-20));
check(
  "同じ節の前2日・後1日だけを平均する（前の節の日を混ぜない）",
  mid?.exhibitionBeforeDays === 2 &&
    mid?.exhibitionAfterDays === 1 &&
    Math.abs(mid.exhibitionBefore - 6.87) < 1e-9 &&
    Math.abs(mid.exhibitionAfter - 6.6) < 1e-9,
);
check(
  "差の向きは判定と同じ（improved なら後の平均が前より速い＝小さい）",
  both.every((e) =>
    e.interpretation === "improved"
      ? e.exhibitionAfter < e.exhibitionBefore
      : e.interpretation === "declined"
        ? e.exhibitionAfter > e.exhibitionBefore
        : true,
  ),
);
check(
  "片側に展示が無い交換は、平均を null にする（画面は差を出さない）",
  events
    .filter((e) => e.interpretation === null)
    .every((e) => e.exhibitionBefore === null || e.exhibitionAfter === null),
);

const { sameMeetWindow } = await import("../../src/pure/sameMeetWindow.js");
const s = ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24"].map((date) => ({ date }));
const dates = (xs) => xs.map((x) => x.date);
const w0 = sameMeetWindow(s, 3, 3);
check("節の初日の交換は、前の節（日が空いた所より前）を前の窓に入れない", JSON.stringify(dates(w0.before)) === "[]" && w0.after.length === 3);
const w1 = sameMeetWindow(s, 5, 3);
check("節の途中の交換は、同じ節の日だけ（前2日・後2日）", JSON.stringify(dates(w1.before)) === JSON.stringify(["2026-11-20", "2026-11-21"]) && JSON.stringify(dates(w1.after)) === JSON.stringify(["2026-11-23", "2026-11-24"]));
const w2 = sameMeetWindow(s, 2, 3);
check("節の最終日の交換は、次の節を後の窓に入れない", w2.before.length === 2 && w2.after.length === 0);

if (failures.length) {
  say(`\n${failures.length}件失敗`);
  process.exit(1);
}
say("\nすべて成功");
