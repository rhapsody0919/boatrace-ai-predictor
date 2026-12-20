#!/usr/bin/env node
/**
 * /my の「今日の会場の傾向」の行（venueTrendToday.js）が、会場ごとに確定 n/総R・1号艇の1着・万舟の母数を数え、
 * 不成立と未確定を数えず、確定が少ない会場には直近1年との差を出さないことを照らす。
 *
 * 崩れると、不成立が分母に入って率が薄まる・万舟率の母数が確定Rと食い違う・3Rしか終わっていない会場に「差」が付く。
 *
 *   node scripts/maintenance/verify-my-venue-trend-today.js
 */
import assert from "node:assert/strict";
import { buildVenueTrendRows as build, MIN_DONE } from "../../src/pure/venueTrendToday.js";

// 規則は試験が自分で渡す（本物の判定は utils の isUsableRaceResult・HIGH_PAYOUT_YEN で、services が渡す。ここでは純関数が渡された規則に従うことだけを見る）
const rules = { isUsable: (r) => r.rank1 !== null && r.race_status !== "no_race", highPayoutYen: 10000 };
const buildVenueTrendRows = (races, results, stats) => build(races, results, stats, rules);

const stats = { venues: { 1: { courseRaces: 1000, courses: [{ course: 1, rate: 50 }] } } };
const races = [];
for (let n = 1; n <= 12; n += 1) races.push({ race_id: `2026-10-09-01-${String(n).padStart(2, "0")}`, venue_code: 1 });
races.push({ race_id: "2026-10-09-02-01", venue_code: 2 });
const id = (n) => `2026-10-09-01-${String(n).padStart(2, "0")}`;
const res = (n, rank1, payout, race_status = null) => ({ race_id: id(n), rank1, payout_trio: payout, race_status });

// 万舟の線は渡された値で決まる（20000円の線なら 25000 だけが万舟、10000円の線では 12000 も万舟）
const withLine = (line, payouts) => build(races, payouts.map((p, i) => res(i + 1, 1, p)), stats, { ...rules, highPayoutYen: line })[0].manshuCount;
assert.equal(withLine(10000, [12000, 25000, 900]), 2);
assert.equal(withLine(20000, [12000, 25000, 900]), 1);

// 6R確定: 1号艇が1着3本（R1・R2・R3）、万舟1本（R4）、不成立1本（R5）は数えない、配当なし1本（R6）は万舟の母数に入れない
const rows = buildVenueTrendRows(races, [
  res(1, 1, 800), res(2, 1, 1200), res(3, 1, 900), res(4, 4, 25000), res(5, 2, 500, "no_race"), res(6, 3, null), res(7, null, null),
], stats);
const v1 = rows[0];
assert.deepEqual([v1.venueCode, v1.total, v1.done, v1.boat1Wins, v1.payoutCount, v1.manshuCount], [1, 12, 5, 3, 4, 1]);
assert.equal(v1.boat1Rate, 60);
assert.equal(v1.manshuRate, 25);
assert.equal(v1.diff, 10);
assert.equal(v1.baseRate, 50);

// 結果がまだ無い会場は 0/総R・率なし
assert.deepEqual([rows[1].venueCode, rows[1].total, rows[1].done, rows[1].boat1Rate, rows[1].diff], [2, 1, 0, null, null]);

// 確定が MIN_DONE 未満なら率は出すが差は出さない
const few = buildVenueTrendRows(races, [res(1, 1, 800), res(2, 1, 900)], stats)[0];
assert.ok(2 < MIN_DONE);
assert.equal(few.boat1Rate, 100);
assert.equal(few.diff, null);

// 直近1年の値が無い会場は差を出さない
assert.equal(buildVenueTrendRows(races, [res(1, 1, 800), res(2, 1, 900), res(3, 2, 700)], { venues: {} })[0].diff, null);

// 別の会場の結果・知らない race_id は数えない
assert.equal(buildVenueTrendRows(races, [{ race_id: "2026-10-09-03-01", rank1: 1, payout_trio: 1 }], stats)[0].done, 0);
console.log("OK: verify-my-venue-trend-today");
