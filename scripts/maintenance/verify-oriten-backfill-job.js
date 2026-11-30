// オリジナル展示の過去分（段1）のジョブ（scripts/lib/boatcast/oritenBackfillJob.js）が、窓・上限・カナリア・止め方を設計 oriten-backfill.md §4・§5 どおりに守ることを守る
// - 窓の外・今夜の上限・今夜を止めた夜は、1件も取らない（shadow の V0 は verify-oriten-backfill-v0.js）
// - カナリア（bc_mst・既知の bc_oriten）が 200 でなければ、ジョブ自身を off にして error（取り込みの取得は0件）
// - 200 は kb_archive_extra に書いて台帳 done、403 は台帳 retry、日の対象が尽きたら次の日へ進む
// - 自分で off にするときは outcome ok で cursor を残し report.selfStopped に理由（ラッパは error のとき cursor を保存しない）
// - 429 は台帳を変えずに今夜を止める（cursor.stoppedNight）。対象24件以上の日が2日まるごと 403 なら off。5xx は error、consecutive_failures を足して3回で off
// - 会場ごとに、対象6件以上の日が3日まるごと 403 なら休ませ（cursor.pausedVenues）、以後その会場を取らない
// - 1夜の上限の段: 前の夜を台帳の数で締め、上限まで取った夜が続けば上の段の上限で取る。カナリアの 429 は off にせず今夜を止め、段を止めた印にする
// - 1起動は始めから240秒を過ぎたら新しい1件を始めない（強制終了で cursor を失わない）
// - api/cron の maxDuration は 300（レジストリの行と同じ値。registry.js は大きく、ここで変異を落とせないので import しない）
// 外部接続なし（取得・DB は差し替え）
import { test } from "node:test";
import assert from "node:assert/strict";
import { runOritenBackfill } from "../lib/boatcast/oritenBackfillJob.js";
import { ORITEN_BACKFILL_POLICY as P } from "../lib/boatcast/oritenBackfillPlan.js";
import { THREE } from "./verifyData/oriten-backfill-fixtures.js";
import { config as cronConfig } from "../../api/cron/boatcast-oriten-backfill.js";

const NIGHT = new Date("2026-11-29T15:00:00Z"); // JST 11/30 00:00、前日は 11/29
const DAY = new Date("2026-11-29T03:00:00Z"); // JST 12:00

function harness({ targets = {}, retries = [], tried = 0, prevTried = 0, status = () => 200, canary = { ok: true }, mode = "live", cursor, now = NIGHT, failures = 0, stepMs = 0 } = {}) {
  const calls = { urls: [], progress: [], extra: [], off: [] };
  const io = {
    countTriedSince: async (_c, _since, until) => (until ? prevTried : tried),
    listRetries: async () => retries,
    listTargets: async (_c, date) => ({ targets: (targets[date] ?? []).map((raceId) => ({ raceId, prev: null })), raceCount: (targets[date] ?? []).length || 1 }),
    hasMetaColumns: async () => false,
    upsertProgress: async (_c, row) => calls.progress.push(row),
    writeKbExtra: async (_c, rows) => (calls.extra.push(rows), 1 + rows.boats.length),
    setModeOff: async (_c, _job, reason) => calls.off.push(reason),
  };
  let t = now.getTime();
  const politeFetch = async (url) => {
    calls.urls.push(url);
    t += stepMs;
    const s = url.includes("20250614_12_01") || url.includes("20240311_24_01") ? 200 : status(url);
    return { status: s, text: async () => THREE, headers: { get: () => null } };
  };
  const ctx = { mode, now: () => new Date(t), politeFetch, client: {}, state: { cursor, consecutive_failures: failures }, shouldStop: () => false };
  const deps = { io, pacer: { wait: async () => {} }, canary: async () => ({ detail: "canary 403", ...canary }) };
  return { run: () => runOritenBackfill(ctx, deps), calls };
}

const kbCursor = (extra = {}) => ({ date: "2025-06-13", ...extra });
const ids = (date, n) => Array.from({ length: n }, (_, i) => `${date}-${i < 12 ? "24" : "23"}-${String((i % 12) + 1).padStart(2, "0")}`);

test("取らない時: 窓の外・上限・今夜を止めた夜", async () => {
  for (const opts of [{ now: DAY }, { tried: P.nightlyCaps[0] }, { cursor: kbCursor({ stoppedNight: "2026-11-29" }) }]) {
    const h = harness(opts);
    const res = await h.run();
    assert.equal(h.calls.urls.length, 0, JSON.stringify(opts));
    assert.ok(res.report.skipped);
  }
});

test("カナリアが 200 でなければ off", async () => {
  const h = harness({ canary: { ok: false, status: 403 }, cursor: kbCursor(), targets: { "2025-06-13": ["2025-06-13-24-01"] } });
  const res = await h.run();
  assert.ok(res.report.selfStopped, "自分で off にしても cursor を残すため outcome は ok");
  assert.equal(res.cursor.date, "2025-06-13");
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
  assert.match(res.report.selfStopped, /2日/);
  assert.equal(h.calls.off.length, 1);
  assert.equal(h.calls.progress.length, 48);
});

test("5xx は error で返し、ラッパの consecutive_failures が今回で3回なら off", async () => {
  const day = { "2025-06-13": ["2025-06-13-24-01"] };
  const first = harness({ cursor: kbCursor(), targets: day, status: () => 500, failures: 0 });
  assert.equal((await first.run()).outcome, "error");
  assert.equal(first.calls.off.length, 0);
  const third = harness({ cursor: kbCursor(), targets: day, status: () => 500, failures: 2 });
  const res = await third.run();
  assert.match(res.report.selfStopped, /3回/);
  assert.equal(third.calls.off.length, 1);
});

test("会場ごとに3日まるごと 403 なら休ませ、その会場を取らない", async () => {
  const targets = {};
  for (const d of ["2025-06-13", "2025-06-14", "2025-06-15", "2025-06-16"]) {
    targets[d] = [...Array.from({ length: 6 }, (_, i) => `${d}-24-0${i + 1}`), `${d}-23-01`];
  }
  const h = harness({ cursor: kbCursor(), targets, status: (u) => (u.includes("_24_") && !u.includes("20250614_12_01") ? 403 : 200) });
  const res = await h.run();
  assert.deepEqual(res.cursor.pausedVenues, ["24"]);
  assert.equal(h.calls.urls.filter((u) => u.includes("20250616_24_")).length, 0, "休ませた後は取らない");
  assert.ok(res.report.warnings.some((w) => w.includes("24")));
});

test("api/cron の maxDuration は 300（レジストリの boatcast_oriten_backfill.maxDurationSec と同じ値を書く。レジストリの形は verify-scrape-jobs が見る）", () => {
  assert.equal(cronConfig.maxDuration, 300);
});

test("段: 前の夜を台帳の数で締めて上の段の上限で取る", async () => {
  const ramp = { stage: 0, cleanNights: 1, nightId: "2026-11-28", stopped: false, troubled: false, ceilingStage: null };
  const up = await harness({ cursor: kbCursor({ ramp }), prevTried: 1000, tried: 2990, targets: { "2025-06-13": ids("2025-06-13", 24) } }).run();
  assert.deepEqual([up.report.ramp.stage, up.report.ramp.cap, up.report.tried], [1, 3000, 10]);
  const short = await harness({ cursor: kbCursor({ ramp }), prevTried: 999, tried: 1000 }).run();
  assert.deepEqual([short.report.ramp.stage, short.report.skipped], [0, "nightly_cap"]);
});

test("段: カナリアの 429 は off にせず今夜を止め、止めた印を付ける", async () => {
  const h = harness({ canary: { ok: false, status: 429 }, cursor: kbCursor(), targets: { "2025-06-13": ["2025-06-13-24-01"] } });
  const res = await h.run();
  assert.equal(h.calls.off.length, 0);
  assert.equal(res.cursor.stoppedNight, "2026-11-29");
  assert.equal(res.cursor.ramp.stopped, true);
});

test("1起動は240秒を過ぎたら新しい1件を始めない", async () => {
  const h = harness({ cursor: kbCursor(), targets: { "2025-06-13": ids("2025-06-13", 24) }, stepMs: 60000 });
  const res = await h.run();
  assert.ok(res.report.tried > 0 && res.report.tried < 24, `tried=${res.report.tried}`);
  assert.equal(res.cursor.date, "2025-06-13", "途中で切っても cursor は ok で残る");
});
