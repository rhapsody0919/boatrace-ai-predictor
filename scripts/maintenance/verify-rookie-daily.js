// 朝のジョブの新人の部分（scripts/lib/rookieDaily.js）が、前日の節目を過去分の CLI と同じ数え方で足し、結果の訂正で消えた節目を消し、今日の新人ごとの要約を db-draft の定義どおりに作る（plan §4・§5、spec FR-2）
// - 前日より前の節目は二度出さない。前日に記録した節目は数え直して残るなら残し、消えた・替わったなら消す
// - 走の数（run_no）は RPC の新人の走の数に前日の走を足した数。最初の走の日の無い選手は前日が初出（0日）
// - rookie_daily: 新人（登番 > 5069 で730日以内）だけ、選手ごとに1行。月ごとの n は着なしの走（pos=7）を含み、top3 は着が1〜3
// 外部接続なし
import assert from "node:assert/strict";
import { isRookieOn, planMilestones, rookieDailyRows, runsByRacer } from "../lib/rookieDaily.js";

const day = "2026-12-09";
const fact = (race_id, racer_ids, finish_order, extra = {}) => ({ race_id, race_date: day, has_result: true, is_final: false, racer_ids, finish_order, ...extra });
// 5100: 前日に初勝利（それまでに3着内あり）。5200: 前日が初出で3着。4000: 新人でない
const facts = [
  fact("2026-12-09-01-01", [5100, 4000, 5200, null, null, null], [1, 3, 2, null, null, null]),
  fact("2026-12-09-01-07", [4000, 5100, null, null, null, null], [1, 2, null, null, null, null], { is_final: true }),
];
const first = new Map([[5100, "2026-06-01"], [4000, "2019-04-02"]]);
const runs = runsByRacer([{ r: 5100, d: "2026-06-01", rn: 1, pos: 2 }, { r: 5100, d: "2026-11-30", rn: 3, pos: 7 }]);
const existing = [{ racer_id: 5100, kind: "first_top3", achieved_on: "2026-06-01", race_id: "2026-06-01-02-01" }];

let p = planMilestones({ facts, day, first, runs, existing });
const got = (xs) => xs.map((m) => `${m.racer_id}:${m.kind}:${m.race_id.slice(-5)}:${m.run_no}:${m.days_since_debut}`).sort();
assert.deepEqual(got(p.insert), [
  "5100:first_final:01-07:4:191",
  "5100:first_win:01-01:3:191",
  "5200:first_top3:01-01:1:0",
], "前日の節目。前日より前の first_top3 は出さない。run_no は RPC の2走＋前日の走");
assert.deepEqual(p.remove, []);

// 07:40 に書いた前日の節目は、数え直して残れば消さない
const wrote = p.insert.map(({ racer_id, kind, achieved_on, race_id }) => ({ racer_id, kind, achieved_on, race_id }));
p = planMilestones({ facts, day, first, runs, existing: [...existing, ...wrote] });
assert.equal(p.insert.length, 3, "数え直しても同じ節目（書くのは ON CONFLICT DO NOTHING）");
assert.deepEqual(p.remove, [], "残る節目は消さない");

// 結果の訂正: 01-01 の着が替わり 5100 は2着、5200 は4着
const fixed = [fact("2026-12-09-01-01", [5100, 4000, 5200, null, null, null], [2, 1, 4, 3, null, null]), facts[1]];
p = planMilestones({ facts: fixed, day, first, runs, existing: [...existing, ...wrote] });
assert.deepEqual(got(p.remove), ["5100:first_win:01-01:undefined:undefined", "5200:first_top3:01-01:undefined:undefined"], "訂正で消えた節目を消す");
assert.deepEqual(got(p.insert), ["5100:first_final:01-07:4:191"]);

// 訂正で替わった: 5100 の初勝利が 01-01 から 01-07 へ（同じ kind で race が違う行は消して入れ直す）
const moved = [fact("2026-12-09-01-01", facts[0].racer_ids, [2, 3, 1, null, null, null]), fact("2026-12-09-01-07", facts[1].racer_ids, [2, 1, null, null, null, null], { is_final: true })];
p = planMilestones({ facts: moved, day, first, runs, existing: [...existing, ...wrote] });
assert.deepEqual(got(p.remove), ["5100:first_win:01-01:undefined:undefined"]);
assert.ok(got(p.insert).includes("5100:first_win:01-07:4:191"));

// 結果の無いレースは数えない
p = planMilestones({ facts: facts.map((f) => ({ ...f, has_result: false })), day, first, runs, existing: [] });
assert.deepEqual(p.insert, []);

// 新人の判定
assert.equal(isRookieOn(5070, "2024-12-09", "2026-12-09"), true, "730日目は新人");
assert.equal(isRookieOn(5070, "2024-12-08", "2026-12-09"), false, "731日目は新人でない");
assert.equal(isRookieOn(5070, undefined, "2026-12-09"), true, "最初の走が無ければ今日が初出");
assert.equal(isRookieOn(5069, undefined, "2026-12-09"), false, "登番 5069 は新人でない");

// rookie_daily
const today = "2026-12-10";
const rows = rookieDailyRows({
  entries: [
    { race_id: "2026-12-10-03-08", racer_id: 5100 }, { race_id: "2026-12-10-03-02", racer_id: 5100 },
    { race_id: "2026-12-10-03-02", racer_id: 4000 }, { race_id: "2026-12-10-03-02", racer_id: null },
    { race_id: "2026-12-10-04-01", racer_id: 5300 }, { race_id: "2026-12-10-04-01", racer_id: 5090 },
  ],
  today,
  first: new Map([[5100, "2026-06-01"], [4000, "2019-04-02"], [5090, "2023-01-01"]]),
  runs: runsByRacer([{ r: 5100, d: "2026-06-01", rn: 1, pos: 2 }, { r: 5100, d: "2026-06-03", rn: 5, pos: 7 }, { r: 5100, d: "2026-11-30", rn: 3, pos: 3 }]),
  generatedAt: "2026-12-09T22:41:00Z",
});
assert.deepEqual(rows, [
  {
    race_date: today, racer_id: 5100, first_run_date: "2026-06-01", runs_before: 3,
    monthly_top3: [{ m: "2026-06", n: 2, top3: 1 }, { m: "2026-11", n: 1, top3: 1 }],
    race_ids: ["2026-12-10-03-02", "2026-12-10-03-08"], generated_at: "2026-12-09T22:41:00Z",
  },
  { race_date: today, racer_id: 5300, first_run_date: today, runs_before: 0, monthly_top3: [], race_ids: ["2026-12-10-04-01"], generated_at: "2026-12-09T22:41:00Z" },
], "新人だけ（4000 は登番、5090 は730日を過ぎ）。着なし（pos=7）は n に数え top3 に数えない。今日が初出なら first_run_date は今日");

console.log("verify-rookie-daily: OK");
