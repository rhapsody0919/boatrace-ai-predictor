// オリジナル展示の過去分で、会場が BOATCAST に出し始める前の日（津は 2025-10-04 より前）を対象にせず、V0 の unrecognized を race_id で残すことを守る
// - venuePublishedOn: 津は 2025-10-03 まで出していない扱い、10-04 から出している。ほかの会場は日に依らず出している
// - listTargets: 2024-03-11 の津のレースは対象に入らず（上限を食わず、会場の休みで津を止めない）、2025-10-04 の津は入る
// - V0 の (b): unrecognized の race_id と構造の異常の1行目を最大20件残す（2026-12-01 の V0 は数しか無く、日・会場を特定できなかった）
// 外部接続なし（DB と取得は差し替え）
import { test } from "node:test";
import assert from "node:assert/strict";
import { venuePublishedOn } from "../lib/boatcast/oritenBackfillPlan.js";
import { listTargets } from "../lib/boatcast/oritenBackfillIo.js";
import { runV0 } from "../lib/boatcast/oritenBackfillV0.js";
import { parseOritenText } from "../lib/boatcast/oritenParser.js";

// supabase-js の問い合わせの鎖の代わり。表ごとに返す行を決め、どの絞り込みでも同じ行を返す
function fakeClient(rowsByTable) {
  return {
    from(table) {
      const result = { data: rowsByTable[table] ?? [], error: null };
      const chain = { then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) };
      for (const m of ["select", "eq", "order", "like", "lt", "gte", "limit"]) chain[m] = () => chain;
      return chain;
    },
  };
}

test("venuePublishedOn は津の出し始めの日を境にする", () => {
  assert.equal(venuePublishedOn("09", "2024-03-11"), false);
  assert.equal(venuePublishedOn("09", "2025-10-03"), false);
  assert.equal(venuePublishedOn("09", "2025-10-04"), true);
  assert.equal(venuePublishedOn("24", "2024-03-11"), true);
});

test("listTargets は出し始める前の津を対象にしない", async () => {
  const day = (date) => ({ race_facts: [`${date}-09-01`, `${date}-09-02`, `${date}-24-01`].map((race_id) => ({ race_id })) });
  const before = await listTargets(fakeClient(day("2024-03-11")), "2024-03-11");
  assert.deepEqual(before.targets.map((t) => t.raceId), ["2024-03-11-24-01"]);
  assert.equal(before.raceCount, 3, "race_facts の数は外した分も数える（0件の知らせを誤らない）");
  const after = await listTargets(fakeClient(day("2025-10-04")), "2025-10-04");
  assert.deepEqual(after.targets.map((t) => t.raceId), ["2025-10-04-09-01", "2025-10-04-09-02", "2025-10-04-24-01"]);
});

test("V0 の (b) は unrecognized の race_id と異常を残す", async () => {
  const bad = parseOritenText("data=\n1\t3\n一周\tまわり足\n");
  assert.equal(bad.status, "unrecognized");
  const env = {
    ctx: { client: {}, shouldStop: () => false },
    io: {
      listStoredOriten: async () => [],
      listTargets: async (_c, date) => ({ targets: date === "2024-03-11" ? [{ raceId: "2024-03-11-24-01", prev: null }] : [], raceCount: 1 }),
    },
    // 前の版の cursor（unrecognizedIds の無い b）から続けても落ちない
    cursor: { v0: { phase: "b", kbIndex: 0, b: { dates: {}, venues: {}, unrecognized: 0 } } },
    win: { inWindow: true, nightId: "2026-12-01" },
    lastDate: "2026-11-30",
    fetchDeps: {},
  };
  await runV0(env, { fetchOne: async () => ({ status: 200, parsed: bad, error: null }), canaryProblem: async () => null });
  assert.equal(env.cursor.v0.b.unrecognized, 1);
  assert.deepEqual(env.cursor.v0.b.unrecognizedIds, [{ raceId: "2024-03-11-24-01", anomaly: bad.anomalies[0] }]);
});
