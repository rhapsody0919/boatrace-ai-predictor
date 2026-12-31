// 出走表の取り直し（段4）の live が、札と距離を空いている所だけに書き、今ある値を書き換えないことを守る
// - race_conditions は行が無ければ race_id だけで作り（在る行は触らない）、値は「その列が NULL」の条件を付けた update で書く
// - 同じレースをもう一度取っても書かない。今ある値とページが違う列は書かずに cursor.differs に数える（取り直しの回は数え直さない）
// - ページから札が読めなければ札を書かず retry。札か距離が NULL だけのレースも対象になる
// - 札・距離の V0 が終わっていない・通っていないときは1件も取らず off。shadow は書かない
// - 根拠: ADR-0101 の追記 2026-12-31「欠けを埋める。今ある値は書き換えない」
// 外部接続なし（取得・DB は差し替え。書き込みの要求は本物の supabase-js）
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { runRacelistBackfill } from "../lib/racelistBackfill/job.js";
import { fillCondition, listTargets } from "../lib/racelistBackfill/io.js";

const PAGE = fs.readFileSync(new URL("../lib/__fixtures__/raceInfo/racelist-2026-09-21-10-04-stabilizer-1200m.html", import.meta.url), "utf8");
const RID = "2026-09-21-10-04";
// fixture の艇の [支部, F数, L数]
const BOATS = [["静岡", 0, 0], ["東京", 1, 0], ["群馬", 0, 0], ["滋賀", 1, 0], ["佐賀", 1, 0], ["福岡", 0, 0]];
const rowsOf = (over = {}) => BOATS.map(([branch, f_count, l_count], i) => ({ race_id: RID, boat_number: i + 1, branch, f_count, l_count, ...over }));

const ok = { match: 300, mismatch: 0, lost: 0 };
const V0 = { phase: "done", a: { cols: { branch: ok, f_count: ok, l_count: ok } }, labels: { cols: { "進入固定": ok, "安定板使用": ok, race_distance_m: ok }, stabilizer: { match: 300, lost: 0, extra: 0, negDay: 374 } } };

async function run({ condition = null, boats = rowsOf(), html = PAGE, mode = "live", v0 = V0, prev = null, differs } = {}) {
  const store = { condition, filled: [], rows: [], progress: [], off: [], urls: [] };
  const io = {
    countTriedSince: async () => 0,
    listRetries: async () => (prev ? [{ raceId: RID, prev }] : []),
    listTargets: async (_c, date) => ({ targets: !prev && date === "2026-09-21" ? [{ raceId: RID, prev: null }] : [] }),
    listExisting: async () => boats,
    listStoredCondition: async () => store.condition,
    writeFill: async (_c, rows) => (store.rows.push(...rows), rows.length),
    fillCondition: async (_c, _id, values) => {
      store.filled.push(values);
      store.condition = { ...store.condition, ...values };
      return Object.keys(values).length;
    },
    upsertProgress: async (_c, row) => store.progress.push(row),
    setModeOff: async (_c, _job, reason) => store.off.push(reason),
    listStoredRaceIds: async () => [],
    listLabeledRaceIds: async () => [],
    listLabelRows: async () => [],
  };
  const politeFetch = async (url) => (store.urls.push(url), { status: 200, text: async () => html });
  const cursor = { date: "2026-09-21", v0, ...(differs ? { differs } : {}) };
  const ctx = { mode, now: () => new Date("2026-12-09T16:00:00Z"), politeFetch, client: {}, state: { cursor }, shouldStop: () => store.urls.length > 0 };
  return { res: await runRacelistBackfill(ctx, { io, pacer: { wait: async () => {} } }), store };
}

test("欠けだけを書き、もう一度取っても書かない", async () => {
  const first = await run({ boats: rowsOf({ branch: null }), condition: { race_labels: null, race_distance_m: null } });
  assert.deepEqual(first.store.filled, [{ race_labels: ["安定板使用"], race_distance_m: 1200 }]);
  assert.deepEqual([first.store.rows.length, first.res.rowsWritten, first.store.progress[0].status], [6, 8, "done"]);
  const again = await run({ condition: first.store.condition });
  assert.deepEqual([again.store.filled.length, again.store.rows.length, again.res.rowsWritten, again.store.progress[0].status], [0, 0, 0, "done"]);
});

test("今ある値がページと違う列は書かずに数え、空いている列だけを書く。取り直しの回は数え直さない", async () => {
  const boats = rowsOf().map((r, i) => (i === 0 ? { ...r, branch: "三重", f_count: 2, l_count: null } : r));
  const { res, store } = await run({ boats, condition: { race_labels: ["進入固定"], race_distance_m: null }, differs: { branch: 1 } });
  assert.deepEqual(store.filled, [{ race_distance_m: 1200 }]);
  assert.deepEqual(store.rows, [{ race_id: RID, boat_number: 1, branch: "三重", f_count: 2, l_count: 0 }]);
  assert.deepEqual(res.report.differs, { branch: 2, f_count: 1, race_labels: 1 });
  assert.deepEqual(res.cursor.differs, res.report.differs);
  const retried = await run({ boats, condition: { race_labels: ["進入固定"], race_distance_m: 1800 }, prev: { attempts: 1 } });
  assert.deepEqual([retried.store.filled.length, retried.res.report.differs, retried.store.progress[0].attempts], [0, {}, 2]);
});

test("札の枠が読めないページは札を書かず retry、距離は書く", async () => {
  const { store } = await run({ html: PAGE.replace("title16_titleLabels__add2020", "renamed") });
  assert.deepEqual(store.filled, [{ race_distance_m: 1200 }]);
  assert.deepEqual(store.progress.map((r) => [r.status, r.last_error]), [["retry", "ページから読めない: race_labels"]]);
});

test("艇が合わないページは、札・距離も書かない", async () => {
  const { store } = await run({ boats: [...rowsOf().slice(0, 5), { ...rowsOf({ branch: null })[5], boat_number: 7 }] });
  assert.deepEqual([store.filled.length, store.rows.length, store.progress[0].status], [0, 0, "retry"]);
});

test("札・距離の V0 が終わっていない・落ちた・件数不足なら、取らずに off", async () => {
  const bad = { match: 290, mismatch: 10, lost: 0 };
  for (const [v0, want] of [
    [{ ...V0, phase: "b" }, /落ちた: なし、合否なし: 進入固定・安定板使用・race_distance_m/],
    [{ ...V0, labels: { cols: { ...V0.labels.cols, "安定板使用": bad }, stabilizer: { ...V0.labels.stabilizer, extra: 10 } } }, /落ちた: 安定板使用、合否なし: なし/],
    [{ ...V0, labels: { ...V0.labels, cols: { ...V0.labels.cols, "進入固定": { match: 149, mismatch: 0, lost: 0 } } } }, /合否なし: 進入固定）/],
  ]) {
    const { store } = await run({ v0 });
    assert.deepEqual([store.urls.length, store.filled.length, store.off.length], [0, 0, 1]);
    assert.match(store.off[0], want);
  }
});

test("shadow は書かない", async () => {
  const { store } = await run({ mode: "shadow", v0: { phase: "a", i: 999, j: 0 } });
  assert.deepEqual([store.filled.length, store.rows.length, store.progress.length], [0, 0, 0]);
});

function db(answers) {
  const sent = [];
  const fetch = async (url, init) => {
    const u = new URL(url);
    sent.push({ method: init?.method ?? "GET", url: u, body: init?.body ? JSON.parse(init.body) : null, prefer: new Headers(init?.headers).get("prefer") });
    return new Response(JSON.stringify(answers(u, init)), { status: 200, headers: { "content-type": "application/json" } });
  };
  return { sent, client: createClient("http://db.invalid", "test-key", { global: { fetch } }) };
}

test("書き込みは、行が無い時だけ作り、NULL の条件を付けた update で列ごとに書く", async () => {
  const { sent, client } = db((url, init) => (init?.method === "PATCH" && url.searchParams.has("race_labels") ? [] : [{ race_id: RID }]));
  assert.equal(await fillCondition(client, RID, { race_labels: [], race_distance_m: 1800 }), 1, "条件に合わない列は数えない");
  assert.deepEqual([sent[0].method, sent[0].body], ["POST", [{ race_id: RID }]]);
  assert.match(sent[0].prefer, /resolution=ignore-duplicates/);
  assert.deepEqual(sent.slice(1).map((s) => [s.method, s.body, s.url.searchParams.get("race_id"), s.url.searchParams.get(Object.keys(s.body)[0])]), [
    ["PATCH", { race_labels: [] }, `eq.${RID}`, "is.null"],
    ["PATCH", { race_distance_m: 1800 }, `eq.${RID}`, "is.null"],
  ]);
});

test("対象は艇の欠けと、札か距離が NULL のレース（行が無い物も）。台帳の行がある物は外す", async () => {
  const ids = [1, 2, 3, 4, 5].map((r) => `2026-09-21-10-0${r}`);
  const full = { race_labels: [], race_distance_m: 1800 };
  const { client } = db((url) => {
    if (url.pathname.endsWith("race_conditions")) return [{ race_id: ids[0], ...full }, { race_id: ids[1], ...full, race_labels: null }, { race_id: ids[2], ...full, race_distance_m: null }, { race_id: ids[4], ...full }];
    if (url.pathname.endsWith("backfill_progress")) return [{ unit_id: ids[2] }];
    return url.searchParams.has("or") ? [{ race_id: ids[4] }] : ids.map((race_id) => ({ race_id }));
  });
  const { targets, raceCount } = await listTargets(client, "2026-09-21");
  assert.deepEqual([targets.map((t) => t.raceId), raceCount], [[ids[1], ids[3], ids[4]], 4]);
});
