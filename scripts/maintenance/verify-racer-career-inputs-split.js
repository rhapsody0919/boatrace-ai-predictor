#!/usr/bin/env node
// 選手の集計の判定の材料（loadJudgeInputs → racer_career_inputs）が、main の --all で範囲ごとに選手を取り、打ち切り（57014）で落ちた範囲は割って取り直し、和が割らないときと同じになることを守る
// - activeFromRangeStart のとき p_active_from は範囲（割った後の範囲も）の始まり。そうでなければ渡した activeFrom のまま
// - 打ち切りで落ちた範囲は半分に割り、種別・節・選手の和は同じ。打ち切り以外の失敗は割らずに投げる
// 2026-12-02 にオーナーの main --all --apply が racer_career_inputs の statement timeout で止まった（1年分の出走表を1回で読んでいた）
// 外部接続なし（RPC は偽の client）
import assert from "node:assert/strict";
import { loadJudgeInputs } from "../lib/racerCareerDb.js";

const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const dayList = (from, to) =>
  Array.from({ length: days(from, to) }, (_, i) => new Date(Date.parse(from) + i * 86400000).toISOString().slice(0, 10));

/** 偽の DB: 1日ごとに選手1人（日の数字）・種別1つ。p_active_from 以降の日の選手だけを返す。fail(args) が文を返せば失敗 */
function fakeClient(fail = () => null) {
  const calls = [];
  return {
    calls,
    rpc: async (fn, args) => {
      if (fn === "racer_career_special_races") return { data: [], error: null };
      assert.equal(fn, "racer_career_inputs");
      calls.push(args);
      const msg = fail(args);
      if (msg) return { data: null, error: { message: msg } };
      const ds = dayList(args.p_from, args.p_to);
      return {
        data: {
          stages: ds.map((d) => `種別${d}`),
          series: ds.map((d) => ({ venue_code: 1, race_date: d, title: "一般戦" })),
          active_racer_ids: args.p_active_from === null ? [] : ds.filter((d) => d >= args.p_active_from).map((d) => Number(d.replaceAll("-", ""))),
        },
        error: null,
      };
    },
  };
}
const ranges = [{ from: "2025-12-03", to: "2025-12-16" }, { from: "2025-12-16", to: "2026-01-01" }];
const allIds = dayList("2025-12-03", "2026-01-01").map((d) => Number(d.replaceAll("-", "")));

// 1. --all: 範囲ごとに、その範囲の始まりから選手を取る
const plain = fakeClient();
const a = await loadJudgeInputs({ client: plain, era: "main", ranges, activeFrom: "2025-12-03", activeFromRangeStart: true });
assert.deepEqual(plain.calls.map((c) => [c.p_from, c.p_to, c.p_active_from]), [
  ["2025-12-03", "2025-12-16", "2025-12-03"],
  ["2025-12-16", "2026-01-01", "2025-12-16"],
]);
assert.deepEqual(a.activeRacerIds, allIds);
assert.equal(a.stageCount, 29);

// 2. 毎夜: 渡した activeFrom のまま
const nightly = fakeClient();
const n = await loadJudgeInputs({ client: nightly, era: "main", ranges: [{ from: "2025-12-03", to: "2026-01-01" }], activeFrom: "2025-12-29" });
assert.deepEqual(nightly.calls.map((c) => c.p_active_from), ["2025-12-29"]);
assert.deepEqual(n.activeRacerIds, [20251229, 20251230, 20251231]);

// 3. 4日より長い範囲は statement timeout → 割って取り直し、和は同じ。割った範囲も始まりから選手を取る
const slow = fakeClient((x) => (days(x.p_from, x.p_to) > 4 ? "canceling statement due to statement timeout" : null));
const logs = [];
const s = await loadJudgeInputs({ client: slow, era: "main", ranges, activeFrom: "2025-12-03", activeFromRangeStart: true, log: (t) => logs.push(t) });
assert.deepEqual(s.activeRacerIds, a.activeRacerIds);
assert.equal(s.stageCount, a.stageCount);
assert.deepEqual(s.finalStages, a.finalStages);
for (const c of slow.calls) assert.equal(c.p_active_from, c.p_from, JSON.stringify(c));
assert.ok(logs.some((t) => t.includes("打ち切り")), "割ったことを記録に出す");

// 4. 毎夜の範囲を割っても activeFrom は動かさない
const slowNightly = fakeClient((x) => (days(x.p_from, x.p_to) > 10 ? "57014" : null));
const sn = await loadJudgeInputs({ client: slowNightly, era: "main", ranges: [{ from: "2025-12-03", to: "2026-01-01" }], activeFrom: "2025-12-29" });
assert.ok(slowNightly.calls.length > 1);
for (const c of slowNightly.calls) assert.equal(c.p_active_from, "2025-12-29");
assert.deepEqual(sn.activeRacerIds, n.activeRacerIds);

// 5. 打ち切り以外の失敗は割らずに投げる
const broken = fakeClient(() => "permission denied for function racer_career_inputs");
await assert.rejects(loadJudgeInputs({ client: broken, era: "main", ranges, activeFrom: null }), /permission denied/);
assert.equal(broken.calls.length, 1);

console.log("verify-racer-career-inputs-split: OK");
