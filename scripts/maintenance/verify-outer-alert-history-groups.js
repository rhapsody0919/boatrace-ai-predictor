#!/usr/bin/env node
/**
 * 選手の履歴の RPC（outer_alert_racer_history）を最初だけ2・3・5人、その後10人ずつ呼んでも、全員が1回ずつ呼ばれ、つないだ中身が
 * 10人ずつの時と同じことを守る。時間切れは割って呼び、1人でも切れたら黙って落とさず失敗にする。
 * 2026-12-31 の朝に最初の10人が8秒の上限で切れた。偽の RPC で見る。DB・ネットワークは使わない。
 */
import assert from "node:assert/strict";
import { callInChunks, chunksOf, fetchHistoryParts, historyGroups } from "../lib/outerAlertHistoryChunks.js";

const TIMEOUT = { message: "canceling statement due to statement timeout" };
const idsOf = (n) => Array.from({ length: n }, (_, i) => 5070 + i);

/** 本番の RPC と同じく、呼ばれた選手の行だけを登録番号の順に返す */
const historyRow = (ids) => ({
  first: Object.fromEntries(ids.map((r) => [r, { run: `2026-01-${String((r % 28) + 1).padStart(2, "0")}` }])),
  rookie_runs: ids.flatMap((r) => [1, 2].map((rn) => ({ r, rn, pos: rn }))),
  st_all: ids.map((r) => ({ r, m: "2026-11", c: 1, st_n: 5 })),
});
/** 組ごとの返りを、使う側と同じく組の順につなぐ */
const joined = (parts) => ({
  first: Object.assign({}, ...parts.map((p) => p.first)), rookie_runs: parts.flatMap((p) => p.rookie_runs), st_all: parts.flatMap((p) => p.st_all),
});

/** 偽の DB の客。timeoutOver 人より多い組は時間切れ。呼ばれて成功した選手と、人数の並びを覚える */
const fakeClient = ({ timeoutOver = Infinity } = {}) => {
  const served = [];
  const sizes = [];
  const rpc = async (name, args) => {
    assert.equal(name, "outer_alert_racer_history");
    assert.deepEqual([args.p_before, args.p_rookie_min], ["2026-12-31", 5069]);
    sizes.push(args.p_racer_ids.length);
    if (args.p_racer_ids.length > timeoutOver) return { data: null, error: TIMEOUT };
    served.push(...args.p_racer_ids);
    return { data: historyRow(args.p_racer_ids), error: null };
  };
  return { rpc, served, sizes };
};
const ARGS = { before: "2026-12-31", rookieMin: 5069 };

// 分け方: 最初は2・3・5人、その後10人ずつ。0人でも半端な人数でも、全員が1回ずつ元の順で入り、空の組は無い
assert.deepEqual(historyGroups(idsOf(32)).map((g) => g.length), [2, 3, 5, 10, 10, 2]);
for (let n = 0; n <= 45; n += 1) {
  const groups = historyGroups(idsOf(n));
  assert.deepEqual(groups.flat(), idsOf(n));
  assert.ok(groups.every((g) => g.length > 0), `${n}人で空の組がある`);
}

// 全員分を読む: 10人ずつの時と、つないだ中身も順も同じ。時間切れで割っても同じ
const plainClient = fakeClient();
const plain = joined((await callInChunks(chunksOf(idsOf(47), 10), (ids) => plainClient.rpc("outer_alert_racer_history", { p_racer_ids: ids, p_before: ARGS.before, p_rookie_min: ARGS.rookieMin }))).parts);
for (const timeoutOver of [Infinity, 4, 1]) {
  const client = fakeClient({ timeoutOver });
  const { parts } = await fetchHistoryParts(client, idsOf(47), ARGS);
  assert.deepEqual(client.served, idsOf(47), "全員が1回ずつ、元の順で返る");
  assert.equal(client.sizes[0], 2, "最初の組は2人");
  assert.deepEqual(joined(parts), plain);
}

// 1人まで割っても切れたら、欠けたまま続けず失敗にする
await assert.rejects(fetchHistoryParts(fakeClient({ timeoutOver: 0 }), idsOf(12), ARGS), /1人.*statement timeout/);

console.log("verify-outer-alert-history-groups: OK");
