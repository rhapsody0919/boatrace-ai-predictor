// オリジナル展示の過去分（段1）のジョブ（scripts/lib/boatcast/oritenBackfillJob.js）が、窓・上限・カナリア・止め方を設計 oriten-backfill.md §4・§5 どおりに守ることを守る
// - 窓の外・shadow・今夜の上限・今夜を止めた夜は、1件も取らない
// - カナリア（bc_mst・既知の bc_oriten）が 200 でなければ、ジョブ自身を off にして error（取り込みの取得は0件）
// - 200 は kb_archive_extra に書いて台帳 done、403 は台帳 retry、日の対象が尽きたら次の日へ進む
// - 429 は台帳を変えずに今夜を止める（cursor.stoppedNight）。対象24件以上の日が2日まるごと 403 なら off。5xx の起動が3回続けば off
// - レジストリの行（continuous・race.boatcast.jp・稼働 23:00〜23:59）と api/cron の maxDuration が一致する
// 外部接続なし（取得・DB は差し替え）
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ORITEN_BACKFILL_JOB, runOritenBackfill } from "../lib/boatcast/oritenBackfillJob.js";
import { ORITEN_BACKFILL_POLICY as P } from "../lib/boatcast/oritenBackfillPlan.js";
import { SCRAPE_JOBS } from "../lib/scrapeJobs/registry.js";
import { THREE } from "./verifyData/boatcast-job-fixtures.js";

const NIGHT = new Date("2026-11-29T15:00:00Z"); // JST 11/30 00:00、前日は 11/29
const DAY = new Date("2026-11-29T03:00:00Z"); // JST 12:00

function harness({ targets = {}, retries = [], tried = 0, status = () => 200, canaryOk = true, mode = "live", cursor, now = NIGHT } = {}) {
  const calls = { urls: [], progress: [], extra: [], off: [] };
  const io = {
    countTriedSince: async () => tried,
    listRetries: async () => retries,
    listTargets: async (_c, date) => (targets[date] ?? []).map((raceId) => ({ raceId, prev: null })),
    upsertProgress: async (_c, row) => calls.progress.push(row),
    writeKbExtra: async (_c, rows) => (calls.extra.push(rows), 1 + rows.boats.length),
    setModeOff: async (_c, _job, reason) => calls.off.push(reason),
  };
  const politeFetch = async (url) => {
    calls.urls.push(url);
    const s = url.includes("20250614_12_01") || url.includes("20240311_24_01") ? 200 : status(url);
    return { status: s, text: async () => THREE, headers: { get: () => null } };
  };
  const ctx = { mode, now: () => now, politeFetch, client: {}, state: cursor ? { cursor } : null, shouldStop: () => false };
  const deps = { io, pacer: { wait: async () => {} }, canary: async () => ({ ok: canaryOk, detail: "canary 403" }) };
  return { run: () => runOritenBackfill(ctx, deps), calls };
}

const kbCursor = (extra = {}) => ({ date: "2025-06-13", targets: 0, ok: 0, emptyDays: 0, errorStreak: 0, ...extra });
const ids = (date, n) => Array.from({ length: n }, (_, i) => `${date}-${i < 12 ? "24" : "23"}-${String((i % 12) + 1).padStart(2, "0")}`);

test("取らない時: 窓の外・shadow・上限・今夜を止めた夜", async () => {
  for (const opts of [{ now: DAY }, { mode: "shadow" }, { tried: P.nightlyCap }, { cursor: kbCursor({ stoppedNight: "2026-11-29" }) }]) {
    const h = harness(opts);
    const res = await h.run();
    assert.equal(h.calls.urls.length, 0, JSON.stringify(opts));
    assert.ok(res.report.skipped);
  }
});

test("カナリアが 200 でなければ off", async () => {
  const h = harness({ canaryOk: false, cursor: kbCursor(), targets: { "2025-06-13": ["2025-06-13-24-01"] } });
  const res = await h.run();
  assert.equal(res.outcome, "error");
  assert.equal(h.calls.off.length, 1);
  assert.equal(h.calls.progress.length, 0);
});

test("200 は書いて done、403 は retry、尽きたら次の日", async () => {
  const day = ["2025-06-13-24-01", "2025-06-13-24-02", "2025-06-13-24-03"];
  const h = harness({ cursor: kbCursor(), targets: { "2025-06-13": day }, status: (u) => (u.endsWith("_24_02.txt") ? 403 : 200) });
  const res = await h.run();
  assert.deepEqual(h.calls.progress.map((r) => r.status), ["done", "retry", "done"]);
  assert.equal(h.calls.extra.length, 2);
  assert.ok(res.cursor.date > "2026-11-29", "前日まで進み終える");
  assert.equal(h.calls.off.length, 0);
});

test("429 は台帳を変えず今夜を止める", async () => {
  const h = harness({ cursor: kbCursor(), targets: { "2025-06-13": ["2025-06-13-24-01"] }, status: () => 429 });
  const res = await h.run();
  assert.equal(h.calls.progress.length, 0);
  assert.equal(res.cursor.stoppedNight, "2026-11-29");
});

test("まるごと 403 の日が2日で off", async () => {
  const targets = { "2025-06-13": ids("2025-06-13", 24), "2025-06-14": ids("2025-06-14", 24) };
  const h = harness({ cursor: kbCursor(), targets, status: () => 403 });
  const res = await h.run();
  assert.equal(res.outcome, "error");
  assert.equal(h.calls.off.length, 1);
  assert.equal(h.calls.progress.length, 48);
});

test("5xx の起動が3回続けば off", async () => {
  const h = harness({ cursor: kbCursor({ errorStreak: 2 }), targets: { "2025-06-13": ["2025-06-13-24-01"] }, status: () => 500 });
  const res = await h.run();
  assert.equal(res.outcome, "error");
  assert.match(h.calls.off[0], /3回/);
});

test("レジストリと api/cron の配線", () => {
  const def = SCRAPE_JOBS[ORITEN_BACKFILL_JOB];
  assert.equal(def.kind, "continuous");
  assert.deepEqual(def.hosts, ["race.boatcast.jp"]);
  assert.deepEqual(def.activeHoursJst, { start: "23:00", end: "23:59" });
  const api = readFileSync(new URL("../../api/cron/boatcast-oriten-backfill.js", import.meta.url), "utf8");
  assert.match(api, new RegExp(`maxDuration: ${def.maxDurationSec},`));
});
