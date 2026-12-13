// 新人全体の月の平均の過去分（backfill-outer-alert-rookie-avg.js）が既にある行の2列だけを朝のジョブと同じ数え方で積み直し、朝のジョブ（carryMonthlyAvg）が前の行から引き継いで埋めた月を消さない
// - planBackfill: 行の無い日の走も月に足す・変わらない行は書かない・行に無い日は書かない・行の日の facts が無ければ throw
// - carryMonthlyAvg: 前の行の月にその日を足す。毎日引き継いだ結果が、全部の日から windowAvgOf で数えたものと同じ。24か月より古い月は落とす
// - chainWarning: 前の行が前日でないか、後の行があれば直し方を返す。rookie_day が変わる行（期待0）を数える
// 外部接続なし
import assert from "node:assert/strict";
import { factsFromOf, planBackfill } from "./backfill-outer-alert-rookie-avg.js";
import { carryMonthlyAvg, chainWarning, windowAvgOf } from "../daily/generate-rookie-daily.js";

// 6001 は新人（11/01 が初出）、3000 は新人でない。6001 は 1号艇
const fact = (race_id, top) => ({ race_id, has_result: true, finish_order: top ? [1, 2, 3, 4, 5, 6] : [2, 3, 4, 1, 5, 6], racer_ids: [6001, 3000, 3001, 3002, 3003, 3004] });
const facts = [fact("2026-11-01-01-01", true), fact("2026-11-20-01-01", false), fact("2026-12-10-01-01", true), fact("2026-12-11-01-01", true)];
const first = new Map([[6001, "2026-11-01"]]);
const avg1210 = [{ m: "2026-11", n: 2, top3: 1 }, { m: "2026-12", n: 1, top3: 1 }];

// 12/10 の行は12月分しか持たない（今の本番の形）。12/11 の行は既に正しい
const existing = [
  { race_date: "2026-12-10", rookie_day: { n: 1, top3: 1 }, rookie_monthly_avg: [{ m: "2026-12", n: 1, top3: 1 }] },
  { race_date: "2026-12-11", rookie_day: { n: 1, top3: 1 }, rookie_monthly_avg: [{ m: "2026-11", n: 2, top3: 1 }, { m: "2026-12", n: 2, top3: 2 }] },
];
const { toWrite, stats, dayChanged } = planBackfill({ facts, first, existing });
assert.deepEqual(dayChanged, [], "朝のジョブと同じ数え方なので rookie_day は変わらない");
assert.deepEqual(planBackfill({ facts, first, existing: [{ ...existing[1], rookie_day: { n: 1, top3: 0 } }] }).dayChanged, ["2026-12-11"]);
assert.deepEqual(toWrite, [{ race_date: "2026-12-10", rookie_day: { n: 1, top3: 1 }, rookie_monthly_avg: avg1210 }], "11月（行の無い日）を足し、変わらない 12/11 は書かない");
assert.equal(stats.unchanged, 1);
assert.ok(toWrite.every((r) => !("boats" in r) && !("alerts" in r) && !("calib" in r)), "boats・alerts・calib は書かない");
assert.throws(() => planBackfill({ facts, first, existing: [{ race_date: "2026-12-12", rookie_day: { n: 0, top3: 0 }, rookie_monthly_avg: [] }] }), /race_facts が0件/);
assert.equal(factsFromOf("2026-12-10"), "2024-11-01", "朝のジョブの24か月の窓の月初から読む");

// 引き継ぎ: 12/10 の行（埋めた11月を持つ）から 12/11 を作っても11月が残る
assert.deepEqual(carryMonthlyAvg(avg1210, "2026-12-11", { n: 1, top3: 1 }), existing[1].rookie_monthly_avg);
assert.deepEqual(carryMonthlyAvg(undefined, "2026-12-11", { n: 1, top3: 0 }), [{ m: "2026-12", n: 1, top3: 0 }], "前の行が無ければその日だけ");
assert.deepEqual(carryMonthlyAvg([{ m: "2024-06", n: 5, top3: 1 }], "2026-12-11", { n: 1, top3: 0 }), [{ m: "2026-12", n: 1, top3: 0 }], "前の行が古く間が空いても、窓の外の月は持ち越さない");

assert.equal(chainWarning("2026-12-11", "2026-12-10", undefined), null, "前日の行から引き継げば警告なし");
assert.equal(chainWarning("2026-12-11", undefined, undefined), null, "最初の行");
assert.match(chainWarning("2026-12-11", "2026-12-08", undefined), /--from=2026-12-09 --apply/, "行の抜けた日から直す");
assert.match(chainWarning("2026-12-11", "2026-12-10", "2026-12-12"), /--from=2026-12-11 --apply/, "過去の日の回し直し");

// 毎日引き継いだ結果 = 全部の日から数え直した結果（25か月を超える列で、古い月が落ちることも見る）
const days = Array.from({ length: 800 }, (_, i) => {
  const d = new Date(Date.UTC(2024, 9, 1 + i)).toISOString().slice(0, 10);
  return { race_date: d, rookie_day: { n: (i % 7) + 1, top3: i % 3 } };
});
let carried;
for (const { race_date, rookie_day } of days) carried = carryMonthlyAvg(carried, race_date, rookie_day);
const last = days.at(-1).race_date;
assert.deepEqual(carried, windowAvgOf(days, last));
assert.equal(carried.length, 24);
assert.equal(carried[0].m > "2024-10", true, "24か月より古い月は落とす");

console.log("✅ verify-outer-alert-rookie-backfill: 過去分の積み直しと朝の引き継ぎ");
