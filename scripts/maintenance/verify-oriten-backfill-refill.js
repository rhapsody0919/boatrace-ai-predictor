// オリジナル展示の過去分が、本体に行のあるレースのうち NULL の値のある物だけを取り直し、書き直しの後の版で、埋めるだけのときだけ書くことを守る
// - listTargets: 本体に行があり NULL の無いレースは除き、NULL のあるレースは残す。NULL の行が1000行を超えてもページの輪で全部読む
// - rewrittenAfterRaceDay: Last-Modified がレースの日の翌日 JST 00:00 以降だけ true（無い・前日の版は false）
// - isFillOnly: 計測ありで、保存の（艇, 項目）を全部含み、保存の NULL でない値が全部同じときだけ true
// - ジョブ: 本体に行のあるレースで、書き直しの前の版は台帳 retry で書かない。埋めるだけでない版は書かずに done、warnings に出す
// 外部接続なし（取得・DB は差し替え）
import { test } from "node:test";
import assert from "node:assert/strict";
import { listTargets } from "../lib/boatcast/oritenBackfillIo.js";
import { isFillOnly, rewrittenAfterRaceDay } from "../lib/boatcast/oritenBackfillPlan.js";
import { runOritenBackfill } from "../lib/boatcast/oritenBackfillJob.js";
import { parseOritenText } from "../lib/boatcast/oritenParser.js";
import { HALF } from "./verifyData/oriten-backfill-fixtures.js";

// supabase-js の問い合わせの鎖の代わり。表ごとの行を返し、.range() があればその範囲だけを返す
function fakeClient(rowsByTable) {
  return {
    from(table) {
      let range = null;
      const chain = {
        range: (from, to) => ((range = [from, to]), chain),
        then: (resolve, reject) => {
          const rows = rowsByTable[table] ?? [];
          return Promise.resolve({ data: range ? rows.slice(range[0], range[1] + 1) : rows, error: null }).then(resolve, reject);
        },
      };
      for (const m of ["select", "eq", "order", "like", "is", "in", "lt", "gte", "limit"]) chain[m] = () => chain;
      return chain;
    },
  };
}

const D = "2026-11-17";
test("listTargets は本体に行があっても NULL のあるレースは残す（1000行を超えても読む）", async () => {
  const nullRows = [
    ...Array.from({ length: 1000 }, (_, i) => ({ race_id: `${D}-01-02`, boat_number: 1 + (i % 6), kind: `k${i}` })),
    { race_id: `${D}-01-03`, boat_number: 1, kind: "まわり足" },
  ];
  const client = fakeClient({
    race_facts: ["01-01", "01-02", "01-03", "01-04"].map((r) => ({ race_id: `${D}-${r}` })),
    race_original_exhibition: ["01-01", "01-02", "01-03"].map((r) => ({ race_id: `${D}-${r}` })),
    race_original_exhibition_values: nullRows,
  });
  const { targets } = await listTargets(client, D);
  assert.deepEqual(targets.map((t) => t.raceId), [`${D}-01-02`, `${D}-01-03`, `${D}-01-04`]);
});

test("rewrittenAfterRaceDay は翌日 JST 00:00 を境にする", () => {
  assert.equal(rewrittenAfterRaceDay(`${D}-01-01`, "2026-11-17T15:04:45.000Z"), true); // JST 11/18 00:04
  assert.equal(rewrittenAfterRaceDay(`${D}-01-01`, "2026-11-17T14:59:59.000Z"), false); // JST 11/17 23:59
  assert.equal(rewrittenAfterRaceDay(`${D}-01-01`, "2026-11-17T06:05:45.000Z"), false); // 当日の最初の版
  assert.equal(rewrittenAfterRaceDay(`${D}-01-01`, null), false);
});

const now = parseOritenText(HALF);
const stored = (change = (v) => v) =>
  now.rows.flatMap((r) => now.labels.map((kind, i) =>
    change({ boat_number: r.boatNumber, kind, value: i === 0 ? r.values[i].toFixed(2) : null })));

test("isFillOnly は埋めるだけの版だけを通す", () => {
  assert.equal(now.status, "measured");
  assert.equal(isFillOnly(stored(), now), true, "保存の NULL に値が入る");
  assert.equal(isFillOnly(stored((v) => ({ ...v, value: v.value === null ? null : "99.99" })), now), false, "保存の値と違う");
  assert.equal(isFillOnly([...stored(), { boat_number: 7, kind: "まわり足", value: null }], now), false, "保存の艇が今の版に無い");
  assert.equal(isFillOnly(stored(), { ...now, status: "unmeasurable" }), false, "計測不可の版");
  const gone = { ...now, rows: now.rows.map((r) => (r.boatNumber === 1 ? { ...r, values: [null, ...r.values.slice(1)] } : r)) };
  assert.equal(isFillOnly(stored(), gone), false, "保存の値が今は NULL");
});

// 本体の範囲の1レースをジョブで取る。client は本体に書きにいくと落ちる（processOritenRace を呼ばない確かめ）
async function runOne({ lastModified, storedValues }) {
  const calls = { progress: [] };
  const io = {
    countTriedSince: async () => 0,
    listRetries: async () => [],
    listTargets: async (_c, date) => ({ targets: date === D ? [{ raceId: `${D}-01-01`, prev: null }] : [], raceCount: 1 }),
    hasMetaColumns: async () => false,
    listStoredValues: async () => storedValues,
    upsertProgress: async (_c, row) => calls.progress.push(row),
    writeKbExtra: async () => assert.fail("kb には書かない"),
    setModeOff: async () => assert.fail("off にしない"),
  };
  const client = { from: () => assert.fail("本体に書かない") };
  const politeFetch = async (url) => ({
    status: 200,
    text: async () => (url.includes("bc_mst") ? "20260101\n" : HALF),
    headers: { get: (h) => (h.toLowerCase() === "last-modified" && url.includes(`_${D.replaceAll("-", "")}_`) ? lastModified : null) },
  });
  const ctx = {
    mode: "live", now: () => new Date("2026-11-17T15:30:00Z"), politeFetch, client,
    state: { cursor: { date: D }, consecutive_failures: 0 }, shouldStop: () => false,
  };
  const res = await runOritenBackfill(ctx, { io, pacer: { wait: async () => {} }, canary: async () => ({ ok: true }) });
  return { res, calls };
}

test("ジョブ: 書き直しの前の版は retry で書かない", async () => {
  const { calls } = await runOne({ lastModified: "Tue, 17 Nov 2026 06:05:45 GMT", storedValues: stored() });
  assert.deepEqual(calls.progress.map((r) => [r.unit_id, r.status]), [[`${D}-01-01`, "retry"]]);
  assert.match(calls.progress[0].last_error, /書き直しの前の版/);
});

test("ジョブ: 埋めるだけでない版は書かずに done、warnings に出す", async () => {
  const changed = stored((v) => (v.boat_number === 1 && v.value !== null ? { ...v, value: "99.99" } : v));
  const { res, calls } = await runOne({ lastModified: "Tue, 17 Nov 2026 15:04:45 GMT", storedValues: changed });
  assert.deepEqual(calls.progress.map((r) => r.status), ["done"]);
  assert.ok(JSON.stringify(res).includes("埋めるだけの版でない"), "warnings に出す");
});
