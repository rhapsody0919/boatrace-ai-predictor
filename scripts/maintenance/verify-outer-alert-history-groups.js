#!/usr/bin/env node
/**
 * 選手の履歴の RPC（outer_alert_racer_history）を最初だけ2・3・5人、その後10人ずつ呼んでも、全員が1回ずつ呼ばれ、朝の入力と新人の要約の
 * 値が10人ずつの時と同じことを守る。時間切れは割って呼び、1人でも切れたら黙って落とさず失敗にする。
 * 2026-12-31 の朝に最初の10人が8秒の上限で切れた。偽の RPC で見る。DB・ネットワークは使わない。
 */
import assert from "node:assert/strict";
import { callInChunks, chunksOf, historyGroups } from "../lib/outerAlertHistoryChunks.js";
import { mergeHistory } from "../ml/outer_alert/export.js";
import { historyOf } from "../daily/generate-rookie-daily.js";

const TIMEOUT = { message: "canceling statement due to statement timeout" };
const idsOf = (n) => Array.from({ length: n }, (_, i) => 5070 + i);

/** 本番の RPC と同じく、呼ばれた選手の行だけを登録番号の順に返す */
const historyRow = (ids) => ({
  first: Object.fromEntries(ids.map((r) => [r, { run: r % 7 ? `2026-01-${String((r % 28) + 1).padStart(2, "0")}` : null, female: null }])),
  monthly: ids.map((r) => ({ r, m: "2026-11", out_n: "3", out_in: 1, fin_n: 9, pts: r % 50 })),
  course: ids.map((r) => ({ r, m: "2026-11", c: 1, n: 5, w1: 1, t3: 3, fl: 0, st_n: 5, st_sum: "0.75" })),
  recent: ids.map((r) => ({ r, d: "2026-12-30", v: 2, pos: null })),
  rookie_runs: ids.flatMap((r) => [1, 2].map((rn) => ({ r, d: "2026-12-01", rn, pos: rn }))),
  st_all: ids.map((r) => ({ r, m: "2026-11", c: 1, st_n: 5, st_sum: "0.75" })),
});

/** 偽の DB の客。timeoutOver 人より多い組は時間切れ。呼ばれて成功した選手と、人数の並びを覚える */
const fakeClient = ({ timeoutOver = Infinity } = {}) => {
  const served = [];
  const sizes = [];
  const rpc = async (name, args) => {
    assert.equal(name, "outer_alert_racer_history");
    sizes.push(args.p_racer_ids.length);
    if (args.p_racer_ids.length > timeoutOver) return { data: null, error: TIMEOUT };
    served.push(...args.p_racer_ids);
    return { data: historyRow(args.p_racer_ids), error: null };
  };
  return { rpc, served, sizes };
};
const callOf = (client) => (ids) => client.rpc("outer_alert_racer_history", { p_racer_ids: ids });

// 分け方: 最初は2・3・5人、その後10人ずつ。0人でも半端な人数でも、全員が1回ずつ元の順で入り、空の組は無い
assert.deepEqual(historyGroups(idsOf(32)).map((g) => g.length), [2, 3, 5, 10, 10, 2]);
for (let n = 0; n <= 45; n += 1) {
  const groups = historyGroups(idsOf(n));
  assert.deepEqual(groups.flat(), idsOf(n));
  assert.ok(groups.every((g) => g.length > 0), `${n}人で空の組がある`);
}

// 朝の入力: 10人ずつの時と同じ中身。時間切れで割っても同じ
const plain = mergeHistory((await callInChunks(chunksOf(idsOf(47), 10), callOf(fakeClient()))).parts);
for (const timeoutOver of [Infinity, 4, 1]) {
  const client = fakeClient({ timeoutOver });
  const { parts } = await callInChunks(historyGroups(idsOf(47)), callOf(client));
  assert.deepEqual(client.served, idsOf(47), "全員が1回ずつ、元の順で返る");
  assert.deepEqual(mergeHistory(parts), plain);
}

// 新人の要約も同じ分け方で呼び、時間切れで割っても同じ値
const before = await historyOf(idsOf(23), "2026-12-31", fakeClient());
const split = fakeClient({ timeoutOver: 2 });
assert.deepEqual(await historyOf(idsOf(23), "2026-12-31", split), before);
assert.deepEqual(split.served, idsOf(23));
assert.equal(split.sizes[0], 2, "最初の組は2人");
assert.equal(before.first.size, idsOf(23).filter((r) => r % 7).length, "走の無い新人は最初の日を持たない");

// 1人まで割っても切れたら、欠けたまま続けず失敗にする
await assert.rejects(callInChunks(historyGroups(idsOf(12)), callOf(fakeClient({ timeoutOver: 0 }))), /1人.*statement timeout/);
await assert.rejects(historyOf(idsOf(12), "2026-12-31", fakeClient({ timeoutOver: 0 })), /1人.*statement timeout/);

console.log("verify-outer-alert-history-groups: OK");
