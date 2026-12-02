#!/usr/bin/env node
// kb 層の計算（racer-career-backfill.js --era=kb）が、打ち切り（15秒の AbortError・57014）で落ちた半月を半分に割って数え直し、足し合わせた値が割らないときと同じになることを守る
// - 打ち切りの半月は 2つ→4つ…と割り、1日でも落ちたら投げる
// - 打ち切り以外の失敗は割らずにそのまま投げる
// - 割っても件数・年ごとの艇の行数・最後の日は割らないときと同じ
// 外部接続なし（RPC は偽の関数）
import assert from "node:assert/strict";
import { computeKbCounts } from "../lib/racerCareerCore.js";
import { computeSplittingOnTimeout, isTimeoutError } from "../lib/racerCareerSplit.js";

const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/** compute_racer_career_counts の偽: 1日 = 1着1つ・艇6行。shouldFail(from, to) が返す文で失敗する */
function fakeClient(shouldFail = () => null) {
  const calls = [];
  return {
    calls,
    rpc: async (fn, args) => {
      assert.equal(fn, "compute_racer_career_counts");
      calls.push([args.p_from, args.p_to]);
      const fail = shouldFail(args.p_from, args.p_to);
      if (fail) return { data: null, error: { message: fail } };
      const n = days(args.p_from, args.p_to);
      const last = new Date(Date.parse(`${args.p_to}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
      return {
        data: {
          venue: [],
          term: [{ racer_id: 1, term_start: "2021-05-01", race_grade: "ippan", is_final: false, p1: n }],
          course: [],
          finals: [],
          boat_rows: n * 6,
          max_race_date: last,
        },
        error: null,
      };
    },
  };
}
const inputs = { finalStages: [], overrides: { raceIds: [], grades: [] } };
const p1Of = (acc) => [...acc.get("term").values()].reduce((a, r) => a + r.p1, 0);

// 1. 打ち切りの判定
assert.equal(isTimeoutError(new Error("compute_racer_career_counts の呼び出しに失敗: AbortError: This operation was aborted")), true);
assert.equal(isTimeoutError(new Error("canceling statement due to statement timeout")), true);
assert.equal(isTimeoutError({ message: "57014" }), true);
assert.equal(isTimeoutError(new Error("column x does not exist")), false);

// 2. 割らないときの値
const plain = fakeClient();
const base = await computeKbCounts(plain, inputs, () => {});

// 3. 2021-07-16〜08-01 の半月は 2日より長いと打ち切りで落ちる → 割って数え直し、値は同じ
const slow = fakeClient((from, to) =>
  from >= "2021-07-16" && to <= "2021-08-01" && days(from, to) > 2
    ? "AbortError: This operation was aborted"
    : null,
);
const logs = [];
const split = await computeKbCounts(slow, inputs, (s) => logs.push(s));
assert.equal(p1Of(split.acc), p1Of(base.acc));
assert.equal(p1Of(base.acc), days("2019-04-01", "2025-12-03"));
assert.deepEqual(split.boatsByYear, base.boatsByYear);
assert.equal(split.maxRaceDate, base.maxRaceDate);
assert.ok(slow.calls.length > plain.calls.length, "割った分だけ RPC が増える");
assert.ok(logs.some((s) => s.includes("2021-07-16〜2021-08-01: 打ち切り")), "割ったことを記録に出す");
const july = slow.calls.filter(([f, t]) => f >= "2021-07-16" && t <= "2021-08-01" && days(f, t) <= 2);
assert.equal(july.reduce((a, [f, t]) => a + days(f, t), 0), 16, "割った期間は重ならず、すき間も無い");

// 4. 1日でも落ちれば投げる
await assert.rejects(
  computeSplittingOnTimeout(async () => { throw new Error("AbortError"); }, { from: "2021-07-16", to: "2021-07-18" }),
  /AbortError/,
);

// 5. 打ち切り以外の失敗は割らずに投げる（1回だけ呼ぶ）
const broken = fakeClient(() => "column x does not exist");
await assert.rejects(computeKbCounts(broken, inputs, () => {}), /column x does not exist/);
assert.equal(broken.calls.length, 1);

console.log("verify-racer-career-kb-split: OK");
