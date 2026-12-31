// 出走表の取り直し（段4）が、V0 で落ちた列（体重）を書かず・探さず、落ちた列を書く設定のまま live で動かないことを守る
// - 既定の policy の行に weight_kg の列が無く、upsert の要求（columns と本体）にも無い（既存の体重を null で上書きしない）
// - 体重だけの欠けは対象にしない（DB の絞り込み・済みの判定）
// - live の始めに cursor.v0 の数で、落ちた列か合否の無い列（件数不足・V0 の数なし）が書く列にあれば、1件も取らず書かずに off と alert
// - 根拠: ADR-0101 の追記 2026-12-09「V0 に通った列だけ」、設計 §5、2026-12-31 の V0（体重 98.6% < 99%）
// 外部接続なし（supabase-js は本物で、送る先の fetch を差し替える）
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { runRacelistBackfill } from "../lib/racelistBackfill/job.js";
import { listGapRaceIds, writeFill } from "../lib/racelistBackfill/io.js";
import * as plan from "../lib/racelistBackfill/plan.js";

const FULL = fs.readFileSync(new URL("../lib/__fixtures__/raceInfo/racelist-2026-06-19-02-04-l1.html", import.meta.url), "utf8");
// fixture の艇の [支部, F数, L数]。job を通る確かめは、解析して書いた行をこの値と照らす
const BOATS = [["三重", 1, 0], ["静岡", 0, 0], ["岡山", 0, 0], ["山口", 0, 0], ["埼玉", 0, 1], ["三重", 1, 0]];
const ENTRIES = BOATS.map(([branch, f_count, l_count], i) => ({ boat_number: i + 1, weight_kg: 50, branch, f_count, l_count }));
const RID = "2026-09-30-02-04";
const rowsOf = (over) => ENTRIES.map((e) => ({ race_id: RID, boat_number: e.boat_number, weight_kg: null, branch: null, f_count: null, l_count: null, ...over }));

function recordingClient() {
  const sent = [];
  const fetch = async (url, init) => {
    sent.push({ url: new URL(url), body: init?.body ? JSON.parse(init.body) : null });
    return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
  };
  return { sent, client: createClient("http://db.invalid", "test-key", { global: { fetch } }) };
}

test("upsert の要求に weight_kg の列が無い（既存の体重は書き換わらない）", async () => {
  const { sent, client } = recordingClient();
  const { rows } = plan.buildFixedFillRows(rowsOf({ weight_kg: 52 }), ENTRIES);
  assert.equal(await writeFill(client, rows), 6);
  const columns = sent[0].url.searchParams.get("columns").replaceAll('"', "").split(",").sort();
  assert.deepEqual(columns, ["boat_number", "branch", "f_count", "l_count", "race_id"]);
  assert.ok(sent[0].body.every((r) => !("weight_kg" in r)));
});

test("体重だけの欠けは対象にしない（絞り込み・済みの判定）", async () => {
  const { sent, client } = recordingClient();
  await listGapRaceIds(client, "2026-09-30");
  assert.equal(sent[0].url.searchParams.get("or"), "(branch.is.null,f_count.is.null,l_count.is.null)");
  const out = plan.buildFixedFillRows(rowsOf({ branch: "三重", f_count: 0, l_count: 0 }), ENTRIES);
  assert.deepEqual([out.needed, out.rows.length, plan.fillDecision(out)], [0, 0, "done"]);
});

const counted = (match, mismatch) => ({ match, mismatch, filled: 0, lost: 0, bothNull: 0, skip: 0 });
const PASSED = { weight_kg: counted(1775, 25), branch: counted(1800, 0), f_count: counted(1830, 0), l_count: counted(1830, 0) };

const LABELS_PASSED = { cols: { "進入固定": counted(300, 0), "安定板使用": counted(300, 0), race_distance_m: counted(300, 0) }, stabilizer: { match: 300, lost: 0, extra: 0, negDay: 374 } };

async function live(cols, { ramp, page = { status: 200, text: async () => FULL } } = {}) {
  const calls = { fetch: 0, fill: 0, rows: [], off: [] };
  const io = {
    countTriedSince: async () => 0,
    listRetries: async () => [],
    listTargets: async (_c, date) => ({ targets: date === "2026-09-30" ? [{ raceId: RID, prev: null }] : [] }),
    listExisting: async () => rowsOf({}),
    listStoredCondition: async () => ({ race_labels: [], race_distance_m: 1800 }),
    fillCondition: async () => 0,
    writeFill: async (_c, rows) => ((calls.fill += 1), calls.rows.push(...rows), rows.length),
    upsertProgress: async () => {},
    setModeOff: async (_c, _job, reason) => calls.off.push(reason),
  };
  const politeFetch = async () => ((calls.fetch += 1), page);
  const cursor = { date: "2026-09-30", ...(ramp ? { ramp } : {}), ...(cols ? { v0: { phase: "done", a: { cols }, labels: LABELS_PASSED } } : {}) };
  const ctx = { mode: "live", now: () => new Date("2026-12-09T16:00:00Z"), politeFetch, client: {}, state: { cursor }, shouldStop: () => calls.fetch > 0 };
  return { res: await runRacelistBackfill(ctx, { io, pacer: { wait: async () => {} } }), calls };
}

test("落ちた体重を書かない設定なら live は進む", async () => {
  const { res, calls } = await live(PASSED);
  assert.deepEqual([calls.fetch, calls.fill, calls.off.length, res.report.alerts], [1, 1, 0, []]);
  assert.deepEqual(calls.rows, BOATS.map(([branch, f_count, l_count], i) => ({ race_id: RID, boat_number: i + 1, branch, f_count, l_count })));
});

test("書く列が V0 で落ちていたら、取らず書かずに off と alert", async () => {
  const { res, calls } = await live({ ...PASSED, branch: counted(290, 10) });
  assert.deepEqual([calls.fetch, calls.fill, calls.off.length], [0, 0, 1]);
  assert.match(calls.off[0], /落ちた: branch、合否なし: なし/);
  assert.equal(res.report.alerts[0].key, "self_stopped");
  assert.equal(res.cursor.v0.a.cols.branch.mismatch, 10, "V0 の数は残す");
});

test("件数不足・V0 の数が無い列が書く列にあれば、取らず書かずに off と alert", async () => {
  for (const [cols, want] of [[{ ...PASSED, l_count: counted(200, 0) }, "l_count"], [null, "branch・f_count・l_count"]]) {
    const { res, calls } = await live(cols);
    assert.deepEqual([calls.fetch, calls.fill, calls.off.length], [0, 0, 1], want);
    assert.ok(calls.off[0].includes(`落ちた: なし、合否なし: ${want}`), calls.off[0]);
    assert.equal(res.report.alerts[0].key, "self_stopped");
  }
});

const RAMP = { stage: 1, cleanNights: 0, nightId: "2026-12-09", stopped: false, troubled: false, ceilingStage: null };

test("関門の off は直し方を alert に書き、段（cursor.ramp）を止めた夜にしない", async () => {
  const { res, calls } = await live({ ...PASSED, branch: counted(290, 10), l_count: counted(200, 0) }, { ramp: RAMP });
  assert.match(calls.off[0], /落ちた列は plan\.js の nullColumns に足す/);
  assert.match(calls.off[0], /shadow にして V0 を回す（V0 が終わっていれば cursor\.v0 を消してから）/);
  assert.ok(res.report.alerts[0].text.includes(calls.off[0]));
  assert.deepEqual(res.cursor.ramp, RAMP);
});

test("列の数が null でも off にする", async () => {
  const { calls } = await live({ ...PASSED, f_count: null });
  assert.deepEqual([calls.fetch, calls.fill, calls.off.length], [0, 0, 1]);
  assert.match(calls.off[0], /落ちた: なし、合否なし: f_count/);
});

test("取得の側の off は段を止め、再開で cursor.ramp だけを消すと alert に書く", async () => {
  const { res, calls } = await live(PASSED, { page: { status: 403, text: async () => "" } });
  assert.match(calls.off[0], /再開の前に cursor\.ramp だけを消す/);
  assert.equal(res.cursor.ramp.stopped, true);
});
