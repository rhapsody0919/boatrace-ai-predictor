// オリジナル展示の過去分で、津の出し始め（2025-10-04）より前を対象にせず、V0 が unrecognized を race_id で残し、(a) を保存の NULL でない値で比べることを守る
// - venuePublishedOn: 津は 2025-10-03 まで出していない扱い、10-04 から出している。ほかの会場は日に依らず出している
// - listTargets: 2024-03-11 の津のレースは対象に入らず（上限を食わず、会場の休みで津を止めない）、2025-10-04 の津は入る
// - V0 の (b): unrecognized の race_id と構造の異常の1行目を最大20件残す（2026-12-01 の V0 は数しか無く、日・会場を特定できなかった）
// - V0 の (a) の比べ（設計 §6 の 2026-12-01 の追記）: 保存の NULL に値が入ったのは一致（filled）、保存の値の違い・値の消え・計測状態・
//   項目名・艇の違いは不一致、保存が空は emptyStored で compared に入れない。hash まで同じは strict
// 外部接続なし（DB と取得は差し替え）
import { test } from "node:test";
import assert from "node:assert/strict";
import { venuePublishedOn } from "../lib/boatcast/oritenBackfillPlan.js";
import { listTargets } from "../lib/boatcast/oritenBackfillIo.js";
import { compareToStored, runV0 } from "../lib/boatcast/oritenBackfillV0.js";
import { computeOritenHash } from "../lib/boatcast/oritenRows.js";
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

// 桐生1R の形（2026-11-17。今は3項目とも値、保存は半周ラップだけ値で まわり足・直線が NULL）
const KIRYU_NOW = parseOritenText(
  "data=\n1\t3\n半周ラップ\tまわり足\t直\u3000線\n" +
    [[18.44, 4.82, 7.51], [18.41, 4.94, 7.55], [18.63, 4.57, 7.46], [18.66, 4.71, 7.45], [18.69, 5.11, 7.4], [18.93, 4.88, 7.53]]
      .map((v, i) => `${i + 1}\t選手${i + 1}\t${v.map((x) => x.toFixed(2)).join("\t")}`).join("\n") + "\n",
);
const STORED = { race_id: "2026-11-17-01-01", content_hash: "x".repeat(64), parser_version: "boatcast-oriten-1", measure_status: 1, item_labels: "半周ラップ|まわり足|直線" };
const storedValues = (change = (v) => v) =>
  KIRYU_NOW.rows.flatMap((r) => KIRYU_NOW.labels.map((kind, i) =>
    change({ race_id: STORED.race_id, boat_number: r.boatNumber, kind, value: kind === "半周ラップ" ? r.values[i].toFixed(2) : null })));

test("V0 (a) の比べ: 埋まった値は一致、違い・消え・形の違いは不一致、空は別に数える", () => {
  assert.equal(KIRYU_NOW.status, "measured");
  assert.deepEqual(compareToStored(STORED, storedValues(), KIRYU_NOW), { kind: "match", strict: false, filled: true });
  assert.deepEqual(compareToStored({ ...STORED, content_hash: computeOritenHash(KIRYU_NOW) }, storedValues(), KIRYU_NOW).strict, true);
  const changed = storedValues((v) => (v.boat_number === 3 && v.kind === "半周ラップ" ? { ...v, value: "18.64" } : v));
  assert.equal(compareToStored(STORED, changed, KIRYU_NOW).kind, "mismatch", "保存の値と違う");
  const gone = parseOritenText("data=\n1\t3\n半周ラップ\tまわり足\t直線\n" +
    KIRYU_NOW.rows.map((r) => `${r.boatNumber}\tx\t${r.boatNumber === 1 ? "--.--" : r.values[0].toFixed(2)}\t5.00\t7.00`).join("\n") + "\n");
  assert.equal(compareToStored(STORED, storedValues(), gone).kind, "mismatch", "保存の値が今は NULL");
  assert.equal(compareToStored({ ...STORED, measure_status: 2 }, storedValues(), KIRYU_NOW).kind, "mismatch", "計測状態の違い");
  assert.equal(compareToStored({ ...STORED, item_labels: "一周|まわり足|直線" }, storedValues(), KIRYU_NOW).kind, "mismatch", "項目名の違い");
  assert.equal(compareToStored(STORED, storedValues().filter((v) => v.boat_number !== 6), KIRYU_NOW).kind, "mismatch", "艇の違い");
  assert.equal(compareToStored(STORED, storedValues((v) => ({ ...v, value: null })), KIRYU_NOW).kind, "emptyStored");
  assert.equal(compareToStored(STORED, [], KIRYU_NOW).kind, "emptyStored", "計測不可（値の行が無い）");
  assert.equal(compareToStored(STORED, null, KIRYU_NOW).kind, "mismatch", "値を読めなければ hash だけ");
});

test("V0 (a) は保存の値を読んで数える", async () => {
  const empty = { ...STORED, race_id: "2026-09-21-02-01" };
  const env = {
    ctx: { client: {}, shouldStop: () => false },
    io: {
      listStoredOriten: async (_c, date) => (date === "2026-09-21" ? [{ ...STORED, race_id: "2026-09-21-01-01" }, empty] : []),
      listStoredValues: async (_c, ids) => [
        ...storedValues().map((v) => ({ ...v, race_id: "2026-09-21-01-01" })),
        { race_id: empty.race_id, boat_number: 1, kind: "一周", value: null },
      ].filter((v) => ids.includes(v.race_id)),
      listTargets: async () => ({ targets: [], raceCount: 1 }),
    },
    cursor: {},
    win: { inWindow: true, nightId: "2026-12-01" },
    lastDate: "2026-09-21",
    fetchDeps: {},
  };
  await runV0(env, { fetchOne: async () => ({ status: 200, parsed: KIRYU_NOW, error: null }), canaryProblem: async () => null });
  const a = env.cursor.v0.a;
  assert.deepEqual([a.compared, a.match, a.strict, a.filled, a.emptyStored, a.mismatch], [1, 1, 0, 1, 1, 0]);
});
