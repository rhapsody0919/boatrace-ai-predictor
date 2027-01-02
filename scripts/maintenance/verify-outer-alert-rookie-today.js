#!/usr/bin/env node
/**
 * トップと /today の「今日走る新人」の組み立て（src/pure/outerAlertRookieToday.js）が、次の締切の近い順・記録上のデビューからの期間・直近6か月の割合を正しく出すことを守る。
 * DB・ネットワークは使わない（純粋関数を直に呼ぶ）。
 *
 * 確かめること:
 *   - 並びは次の締切の近い順（%の大きい順にしない）。締切を過ぎた・中止・艇の無いレースは次のレースに数えない。今日の分を走り終えた新人は出さない
 *   - デビューからの期間は暦の月で「1年2か月」「7か月」「1年」、1か月未満は日数。最初の走の日が今日より後なら RangeError
 *   - 見出しの内訳は締切前と足して全員になる。中止に数えるのは全レースが中止と分かる人だけで、読めないレースは「ほか」
 *   - 直近6か月は古い順で年をまたぐ。走の無い月の割合は null（0% にしない）。平均は新人全体の同じ月
 */
import assert from "node:assert/strict";
import { countRookiesNotOpen, debutSpan, lastMonths, listRookiesClosed, listRookiesToday, monthlySeries } from "../../src/pure/outerAlertRookieToday.js";

// 期間
assert.equal(debutSpan("2025-10-03", "2026-12-12"), "1年2か月");
assert.equal(debutSpan("2025-12-13", "2026-12-12"), "11か月");
assert.equal(debutSpan("2025-12-12", "2026-12-12"), "1年");
assert.equal(debutSpan("2026-05-01", "2026-12-12"), "7か月");
assert.equal(debutSpan("2026-11-30", "2026-12-12"), "12日");
assert.equal(debutSpan("2026-12-12", "2026-12-12"), "0日");
assert.throws(() => debutSpan("2026-12-13", "2026-12-12"), RangeError);

// 6か月と年またぎ
assert.deepEqual(lastMonths("2026-02-10"), ["2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02"]);
assert.throws(() => lastMonths("2026-13-01"), RangeError);

const series = monthlySeries(
  [{ m: "2026-12", n: 12, top3: 3 }, { m: "2026-10", n: 0, top3: 0 }, { m: "2026-05", n: 10, top3: 9 }],
  [{ m: "2026-12", n: 100, top3: 14 }],
  "2026-12-12",
);
assert.deepEqual(series.map((s) => s.m), ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
assert.equal(series[5].rate, 0.25);
assert.equal(series[5].avg, 0.14);
assert.equal(series[3].rate, null); // n=0 の月
assert.equal(series[4].rate, null); // 行の無い月
assert.equal(series[0].avg, null);

// 並びと次のレース
const races = new Map([
  ["A-past", { venue_code: 1, race_number: 1, start_time: "10:00:00", cancelled: false }],
  ["A-next", { venue_code: 1, race_number: 9, start_time: "14:30:00", cancelled: false }],
  ["B-cancel", { venue_code: 2, race_number: 3, start_time: "12:30:00", cancelled: true }],
  ["B-next", { venue_code: 2, race_number: 8, start_time: "15:00:00", cancelled: false }],
  ["C-next", { venue_code: 3, race_number: 4, start_time: "12:14:00", cancelled: false }],
  ["D-past", { venue_code: 4, race_number: 2, start_time: "11:00:00", cancelled: false }],
]);
const ent = (pairs) => new Map(pairs.map(([id, boat]) => [id, { boat, name: `選手${boat}`, grade: "B1" }]));
const entriesByRacer = new Map([
  [5101, ent([["A-past", 3], ["A-next", 5]])],
  [5102, ent([["B-cancel", 2], ["B-next", 4]])],
  [5103, ent([["C-next", 6]])],
  [5104, ent([["D-past", 1]])],
]);
const row = (id, raceIds, monthly = []) => ({ racer_id: id, first_run_date: "2026-01-05", runs_before: 40, monthly_top3: monthly, race_ids: raceIds });
const items = listRookiesToday(
  [row(5101, ["A-past", "A-next"], [{ m: "2026-12", n: 9, top3: 1 }]), row(5102, ["B-cancel", "B-next"], [{ m: "2026-12", n: 4, top3: 4 }]), row(5103, ["C-next"]), row(5104, ["D-past"])],
  races,
  entriesByRacer,
  "12:00",
  [],
  "2026-12-12",
);
assert.deepEqual(
  items.map((it) => [it.racer_id, it.race_id, it.start_time, it.boat]),
  [
    [5103, "C-next", "12:14", 6],
    [5101, "A-next", "14:30", 5],
    [5102, "B-next", "15:00", 4],
  ],
);
assert.equal(items[0].span, "11か月");
assert.equal(items[0].runs, 40);

// 今日でない（nowHHMM=null）は締切で落とさない
assert.equal(listRookiesToday([row(5104, ["D-past"])], races, entriesByRacer, null, [], "2026-12-12").length, 1);

// 見出しの内訳
const all = [
  row(5101, ["A-past", "A-next"]), // 締切前
  row(5104, ["D-past"]), // 締切後
  row(5105, ["B-cancel"]), // 中止
  row(5106, ["B-cancel", "D-past"]), // 中止と締切後 → 締切後
  row(5107, ["B-cancel", "no-such-race"]), // 読めないレース → ほか
  row(5108, []), // レースが無い → ほか（中止にしない）
];
const byRacer = new Map([...entriesByRacer, [5105, ent([["B-cancel", 1]])], [5106, ent([["B-cancel", 2], ["D-past", 2]])]]);
const open = listRookiesToday(all, races, byRacer, "12:00", [], "2026-12-12");
const closed = listRookiesClosed(all, races, byRacer, "12:00", [], "2026-12-12", new Map());
const notOpen = countRookiesNotOpen(all, races, open, closed);
assert.deepEqual(notOpen, { closed: 2, cancelled: 1, other: 2 });
assert.equal(open.length + notOpen.closed + notOpen.cancelled + notOpen.other, all.length);

console.log("verify-outer-alert-rookie-today: ok");
