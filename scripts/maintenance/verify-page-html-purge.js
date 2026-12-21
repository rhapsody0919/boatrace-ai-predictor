#!/usr/bin/env node
/**
 * /api/page-html の CDN の HTML を捨てる cron の判定（scripts/lib/pageHtmlPurge.js）を守る。
 * 指紋は順に依らず・内容が替われば替わる（予想の作り直し・中止・欠場・開催場・日付）。捨てるのは 初回・指紋が違う・配備が違う ときだけ。
 * shadow は捨てず cursor も進めない・live は札 page-html で捨てて cursor を進める・読めないときは error（捨てない）。
 * DB・Vercel には繋がない（読みと捨てを差し替える）。
 */
import assert from "node:assert/strict";
import { createPageHtmlPurgeRun, decidePurge, inputsFingerprint, PURGE_TAG, readInputs } from "../lib/pageHtmlPurge.js";

const base = {
  date: "2026-12-21",
  predictions: [{ race_id: "a", generated_at: "2026-12-21T22:00:00Z" }, { race_id: "b", generated_at: "2026-12-21T22:01:00Z" }],
  cancelledIds: ["c2", "c1"],
  absentIds: ["x"],
  venues: [5, 2, 5],
};
const fp = inputsFingerprint(base);
assert.match(fp, /^[0-9a-f]{16}$/);
assert.equal(inputsFingerprint({ ...base, predictions: [...base.predictions].reverse(), cancelledIds: ["c1", "c2"], venues: [2, 5] }), fp, "順に依らない");
const changed = {
  日付: { ...base, date: "2026-12-22" },
  予想の作り直し: { ...base, predictions: [base.predictions[0], { race_id: "b", generated_at: "2026-12-21T22:09:00Z" }] },
  予想の件数: { ...base, predictions: base.predictions.slice(0, 1) },
  中止: { ...base, cancelledIds: [...base.cancelledIds, "c3"] },
  欠場: { ...base, absentIds: [] },
  開催場: { ...base, venues: [2, 5, 7] },
};
for (const [name, input] of Object.entries(changed)) assert.notEqual(inputsFingerprint(input), fp, `${name}が替われば指紋も替わる`);

assert.deepEqual(decidePurge({ prev: null, fingerprint: fp, deploymentId: "d1" }), { purge: true, reason: "first" });
assert.deepEqual(decidePurge({ prev: { fp: "other", deploy: "d1" }, fingerprint: fp, deploymentId: "d1" }), { purge: true, reason: "inputs" });
assert.deepEqual(decidePurge({ prev: { fp, deploy: "d0" }, fingerprint: fp, deploymentId: "d1" }), { purge: true, reason: "deploy" });
assert.deepEqual(decidePurge({ prev: { fp, deploy: "d1" }, fingerprint: fp, deploymentId: "d1" }), { purge: false, reason: "same" });
assert.deepEqual(decidePurge({ prev: { fp, deploy: null }, fingerprint: fp, deploymentId: null }), { purge: false, reason: "same" }, "Vercel の外（配備 ID なし）では配備の違いを言わない");

const NOW = new Date("2026-12-21T03:00:00Z");
const run = (state, { mode = "live", read = async () => base, env = { VERCEL_DEPLOYMENT_ID: "d1" } } = {}) => {
  const purged = [];
  const result = createPageHtmlPurgeRun({ read, purge: async (tag) => purged.push(tag), env })({ mode, now: () => NOW, state, client: {} });
  return result.then((r) => ({ r, purged }));
};
let out = await run(null);
assert.deepEqual(out.purged, [PURGE_TAG], "初回は捨てる");
assert.deepEqual(out.r.cursor, { fp, deploy: "d1" });
assert.equal(out.r.report.purged, "page-html");
out = await run({ cursor: { fp, deploy: "d1" } });
assert.deepEqual(out.purged, [], "同じなら捨てない");
assert.deepEqual(out.r.cursor, { fp, deploy: "d1" });
out = await run({ cursor: { fp, deploy: "d0" } });
assert.deepEqual(out.purged, [PURGE_TAG], "配備が替われば捨てる");
out = await run({ cursor: { fp: "old", deploy: "d1" } }, { mode: "shadow" });
assert.deepEqual(out.purged, [], "shadow は捨てない");
assert.equal(out.r.cursor, undefined, "shadow は cursor を進めない（live にしたとき捨て損ねない）");
assert.equal(out.r.report.wouldPurge, "page-html");
await assert.rejects(() => run({ cursor: { fp, deploy: "d1" } }, { read: async () => { throw new Error("DB に繋がらない"); } }), /DB に繋がらない/, "読めないときは投げる（捨てない・cursor も進めない）");

// 読み: 1000行に達したら止める・エラーは意味のある文で投げる
const client = (rows, error = null) => ({
  from: (table) => {
    const q = { select: () => q, eq: () => q, like: () => q, then: (ok) => ok({ data: error ? null : rows[table] ?? [], error }) };
    return q;
  },
});
const rows = { outer_alert_predictions: [{ race_id: "a", generated_at: "g" }], races: [{ race_id: "a", venue_code: 2, cancellation_status: "confirmed" }, { race_id: "b", venue_code: 5, cancellation_status: null }], race_start_timings: [{ race_id: "b" }] };
const got = await readInputs(client(rows), "2026-12-21");
assert.deepEqual([got.cancelledIds, got.absentIds, got.venues], [["a"], ["b"], [2, 5]]);
await assert.rejects(() => readInputs(client({ ...rows, races: Array.from({ length: 1000 }, () => ({ race_id: "z" })) }), "2026-12-21"), /1000行/);
await assert.rejects(() => readInputs(client(rows, { message: "boom" }), "2026-12-21"), /読めなかった: boom/);
console.log("verify-page-html-purge: OK");
