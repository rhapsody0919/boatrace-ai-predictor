// 朝のジョブの新人の部分（scripts/lib/rookieDaily.js）が、直近7日の節目を過去分の CLI と同じ数え方で毎回数え直し、結果がそろったまま節目でなくなった行だけを消し、今日の新人ごとの要約を db-draft の定義どおりに作る（plan §4・§5、spec FR-2）
// - 窓の始まりより前の節目は二度出さない。窓の中の節目は数え直した値で書く（取り逃した日・替わった race も直す）
// - 数え直すと無い節目は、そのレースの結果が今もそろっているときだけ消す。レースが無い・結果が無いなら throw（race_facts は一時的に欠けうる）
// - 走の数（run_no）は RPC の新人の走の数（窓の前まで）に窓の走を足した数。窓より前に走の無い選手は窓の中の最初のレースの日が初出（0日）
// - rookie_daily: 新人（登番 > 5069 で730日以内）だけ、選手ごとに1行。月ごとの n は着なしの走（pos=7）を含み、top3 は着が1〜3
// 外部接続なし
import assert from "node:assert/strict";
import { isRookieOn, planMilestones, rookieDailyRows, runsByRacer } from "../lib/rookieDaily.js";

const from = "2026-12-03";
const fact = (race_id, racer_ids, finish_order, extra = {}) => ({ race_id, race_date: race_id.slice(0, 10), has_result: true, is_final: false, racer_ids, finish_order, ...extra });
// 5100: 12-05 に3着（取り逃した日）、12-09 に初勝利と初優出。5200: 12-09 が初出で2着。4000: 新人でない
const facts = [
  fact("2026-12-05-02-03", [4000, 5100, null, null, null, null], [1, 4, 2, null, null, null]),
  fact("2026-12-09-01-01", [5100, 4000, 5200, null, null, null], [1, 3, 2, null, null, null]),
  fact("2026-12-09-01-07", [4000, 5100, null, null, null, null], [1, 2, null, null, null, null], { is_final: true }),
];
const first = new Map([[5100, "2026-06-01"], [4000, "2019-04-02"]]);
const runs = runsByRacer([{ r: 5100, d: "2026-06-01", rn: 1, pos: 5 }, { r: 5100, d: "2026-11-30", rn: 3, pos: 7 }]);
const old = [{ racer_id: 5100, kind: "first_final", achieved_on: "2026-11-30", race_id: "2026-11-30-02-12" }];
const row = ({ racer_id, kind, achieved_on, race_id }) => ({ racer_id, kind, achieved_on, race_id });
const got = (xs) => xs.map((m) => `${m.racer_id}:${m.kind}:${m.race_id.slice(5)}${m.run_no ? `:${m.run_no}:${m.days_since_debut}` : ""}`).sort();

let p = planMilestones({ facts, from, first, runs, existing: old });
assert.deepEqual(got(p.upsert), [
  "5100:first_top3:12-05-02-03:3:187",
  "5100:first_win:12-09-01-01:4:191",
  "5200:first_top3:12-09-01-01:1:0",
], "窓の中を数え直す。窓より前の first_final は出さない。run_no は RPC の2走＋窓の走。窓の中の初出は0日");
assert.deepEqual(p.remove, []);

// 書いた後にもう一度回しても同じ（冪等）。数え直して残る行は消さない
const wrote = [...old, ...p.upsert.map(row)];
p = planMilestones({ facts, from, first, runs, existing: wrote });
assert.equal(p.upsert.length, 3);
assert.deepEqual(p.remove, []);

// 結果の訂正: 12-09-01-01 で 5100 は2着、5200 は4着
const fixed = [facts[0], fact("2026-12-09-01-01", facts[1].racer_ids, [2, 1, 4, 3, null, null]), facts[2]];
p = planMilestones({ facts: fixed, from, first, runs, existing: wrote });
assert.deepEqual(got(p.remove), ["5100:first_win:12-09-01-01", "5200:first_top3:12-09-01-01"], "結果がそろったまま節目でなくなった行を消す");
assert.deepEqual(got(p.upsert), ["5100:first_top3:12-05-02-03:3:187"]);

// 訂正で替わった: 5100 の初勝利が 01-01 から 01-07 へ。上書きで直り、消す行には入らない
const moved = [facts[0], fact("2026-12-09-01-01", facts[1].racer_ids, [2, 3, 1, null, null, null]), fact("2026-12-09-01-07", facts[2].racer_ids, [2, 1, null, null, null, null], { is_final: true })];
p = planMilestones({ facts: moved, from, first, runs, existing: wrote });
assert.ok(got(p.upsert).includes("5100:first_win:12-09-01-07:5:191"));
assert.ok(!got(p.remove).some((x) => x.startsWith("5100:first_win")), "替わった行は消さずに上書き");

// 窓の初日の節目は done に入れず数え直す（入れると数え直しで出ず、消す側に回る）
const onFrom = fact("2026-12-03-04-05", [5100, null, null, null, null, null], [2, 3, 1, null, null, null]);
p = planMilestones({ facts: [onFrom, ...facts], from, first, runs, existing: [...wrote, { racer_id: 5100, kind: "first_top3", achieved_on: from, race_id: onFrom.race_id }] });
assert.ok(got(p.upsert).includes("5100:first_top3:12-03-04-05:3:185"));
assert.deepEqual(p.remove, []);

// レースの結果が今そろっていない・レースが無いときは消さずに止める
assert.throws(() => planMilestones({ facts: [facts[0], { ...facts[1], has_result: false }, facts[2]], from, first, runs, existing: wrote }), /結果が今そろっていない/);
assert.throws(() => planMilestones({ facts: [facts[0], facts[2]], from, first, runs, existing: wrote }), /結果が今そろっていない/);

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
