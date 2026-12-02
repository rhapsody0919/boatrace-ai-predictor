#!/usr/bin/env node
// kb 層の計算（racer-career-backfill.js --era=kb）が、打ち切り（15秒の AbortError・57014）で落ちた半月を半分に割って数え直し、足し合わせた値が割らないときと同じになることを守る
// - 打ち切りの半月は 2つ→4つ…と割り、1日でも落ちたら投げる
// - 打ち切り以外の失敗は割らずにそのまま投げる
// - 割った期間は前→後の順で、重なりもすき間も無い（足し合わせた件数は割らないときと同じ）
// 外部接続なし（RPC の代わりに偽の関数）。racerCareerCore.js の computeKbCounts はこの関数の返す期間ごとに足し合わせる
import assert from "node:assert/strict";
import { computeSplittingOnTimeout, isTimeoutError } from "../lib/racerCareerSplit.js";

const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/** compute_racer_career_counts の偽: 1日 = 1件。shouldFail(from, to) が返す文で失敗する */
function fakeCompute(shouldFail = () => null) {
  const calls = [];
  const fn = async ({ from, to }) => {
    calls.push([from, to]);
    const fail = shouldFail(from, to);
    if (fail) throw new Error(`compute_racer_career_counts の呼び出しに失敗: ${fail}`);
    return { n: days(from, to) };
  };
  return { fn, calls };
}
const half = { from: "2021-07-16", to: "2021-08-01" };
const sumOf = (parts) => parts.reduce((a, p) => a + p.result.n, 0);

// 1. 打ち切りの判定
assert.equal(isTimeoutError(new Error("compute_racer_career_counts の呼び出しに失敗: AbortError: This operation was aborted")), true);
assert.equal(isTimeoutError(new Error("canceling statement due to statement timeout")), true);
assert.equal(isTimeoutError({ message: "57014" }), true);
assert.equal(isTimeoutError(new Error("column x does not exist")), false);
assert.equal(isTimeoutError(null), false);

// 2. 落ちなければ1回で、期間をそのまま返す
const plain = fakeCompute();
assert.deepEqual(await computeSplittingOnTimeout(plain.fn, half), [{ ...half, result: { n: 16 } }]);
assert.equal(plain.calls.length, 1);

// 3. 2日より長いと打ち切りで落ちる → 割って数え直し、期間は前→後で重なりもすき間も無い
const slow = fakeCompute((from, to) => (days(from, to) > 2 ? "AbortError: This operation was aborted" : null));
const logs = [];
const parts = await computeSplittingOnTimeout(slow.fn, half, { log: (s) => logs.push(s) });
assert.equal(sumOf(parts), 16, "足し合わせた件数は割らないときと同じ");
assert.equal(parts[0].from, half.from);
assert.equal(parts.at(-1).to, half.to);
for (let i = 1; i < parts.length; i++) assert.equal(parts[i].from, parts[i - 1].to, "前の終わりが次の始まり");
for (const p of parts) assert.ok(days(p.from, p.to) >= 1 && days(p.from, p.to) <= 2, JSON.stringify(p));
assert.deepEqual(parts.slice(0, 2).map((p) => [p.from, p.to]), [["2021-07-16", "2021-07-18"], ["2021-07-18", "2021-07-20"]]);
assert.ok(logs.some((s) => s.includes("2021-07-16〜2021-08-01: 打ち切り") && s.includes("2021-07-24 で2つに割って")), "割ったことを記録に出す");

// 4. 1日でも落ちれば投げる
await assert.rejects(
  computeSplittingOnTimeout(fakeCompute(() => "AbortError").fn, { from: "2021-07-16", to: "2021-07-18" }),
  /AbortError/,
);

// 5. 打ち切り以外の失敗は割らずに投げる（1回だけ呼ぶ）
const broken = fakeCompute(() => "column x does not exist");
await assert.rejects(computeSplittingOnTimeout(broken.fn, half), /column x does not exist/);
assert.equal(broken.calls.length, 1);

console.log("verify-racer-career-kb-split: OK");
