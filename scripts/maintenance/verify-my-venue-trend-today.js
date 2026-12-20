#!/usr/bin/env node
/**
 * /my の「今日の会場の傾向」の行（venueTrendToday.js）が、会場ごとに確定 n/総R・1号艇の1着・万舟の母数を数え、
 * 不成立と未確定を数えず、並べる直近90日の1号艇の1着率を会場ごとに引き、差（今日−過去）を出さないことを照らす。
 *
 * 崩れると、不成立が分母に入って率が薄まる・万舟率の母数が確定Rと食い違う・数Rしか終わっていない会場に符号つきの「差」が付く（取りまとめ 12/20: 数Rの差は偶然の幅）。
 *
 *   node scripts/maintenance/verify-my-venue-trend-today.js
 */
import assert from "node:assert/strict";
import { buildVenueTrendRows as build } from "../../src/pure/venueTrendToday.js";

// 規則は試験が自分で渡す（本物の判定は utils の isUsableRaceResult・HIGH_PAYOUT_YEN で、services が渡す。ここでは純関数が渡された規則に従うことだけを見る）
const rules = { isUsable: (r) => r.rank1 !== null && r.race_status !== "no_race", highPayoutYen: 10000 };
const buildVenueTrendRows = (races, results, base) => build(races, results, base, rules);

const stats = { 1: { rate: 50.04, races: 840 } };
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
assert.equal(v1.baseRate, 50);
assert.equal(v1.baseRaces, 840);
assert.ok(!("diff" in v1), "差は出さない");

// 結果がまだ無い会場は 0/総R・率なし
assert.deepEqual([rows[1].venueCode, rows[1].total, rows[1].done, rows[1].boat1Rate, rows[1].baseRate, rows[1].baseRaces], [2, 1, 0, null, null, 0]);

// 確定が少なくても今日の率は出す（差は出さないので線は無い）
assert.equal(buildVenueTrendRows(races, [res(1, 1, 800), res(2, 1, 900)], stats)[0].boat1Rate, 100);

// 並べる値が無い会場は null・母数0
const none = buildVenueTrendRows(races, [res(1, 1, 800)], {})[0];
assert.deepEqual([none.baseRate, none.baseRaces], [null, 0]);

// 別の会場の結果・知らない race_id は数えない
assert.equal(buildVenueTrendRows(races, [{ race_id: "2026-10-09-03-01", rank1: 1, payout_trio: 1 }], stats)[0].done, 0);
// 不成立（no_race）と未確定（rank1 が null）は今日の確定数にも1着にも万舟の母数にも入らない
const skipped = buildVenueTrendRows(races, [res(1, 1, 800), res(2, 1, 900, "no_race"), res(3, null, 500)], stats)[0];
assert.equal(skipped.done, 1);
assert.equal(skipped.boat1Wins, 1);
assert.equal(skipped.payoutCount, 1);

// 並べる値は会場ごとに引く（別の会場の値を取り違えない）。値が片方の会場だけにあれば、もう片方は null・母数0
const two = buildVenueTrendRows(races, [res(1, 1, 800)], { 2: { rate: 41.26, races: 77 } });
assert.equal(two[0].baseRate, null);
assert.equal(two[1].baseRate, 41.3);
assert.equal(two[1].baseRaces, 77);

// 並べる値の率は小数1桁に丸め、会場は会場コード順に並ぶ
assert.deepEqual(two.map((r) => r.venueCode), [1, 2]);
assert.equal(buildVenueTrendRows(races, [], { 1: { rate: 33.349, races: 5 } })[0].baseRate, 33.3);

console.log("OK: verify-my-venue-trend-today");
