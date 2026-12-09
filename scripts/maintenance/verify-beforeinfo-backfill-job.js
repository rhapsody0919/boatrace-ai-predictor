// 直前情報の過去分（段3）のジョブ（scripts/lib/beforeinfoBackfill/job.js）が、窓・上限・止め方を設計 beforeinfo-backfill.md §4・§5 どおりに守ることを守る
// - 窓の外（racer_profiles の朝の 03:00 以降を含む）・今夜を止めた夜・今夜の上限・db-draft §3.2 の列が無い・取る向きの印の無い cursor のときは、1件も取らない
// - 200 は kb_archive_extra に書いて台帳 done、艇の無いページは no_file で続ける、日の対象が尽きたら前の日へ進む（新しい日から取る、案B）
// - 403（パスのブレーカーの BreakerOpenError）はジョブ自身を off にし、outcome ok で cursor を残す（台帳は変えない）
// - ホストのブレーカー・429 は台帳を変えず今夜を止める。5xx は error、consecutive_failures を足して3回で off
// - スタート展示のあるページが無い日（対象24件以上）が2日続けば off
// - shadow は V0: 本体の行と比べて cursor.v0 に数え、どのデータの表にも書かない
// - 1起動は始めから240秒を過ぎたら新しい1件を始めない
// 外部接続なし（取得・DB は差し替え）
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { runBeforeinfoBackfill } from "../lib/beforeinfoBackfill/job.js";
import { BreakerOpenError } from "../lib/scrapeJobs/circuitBreaker.js";

const html = (name) => fs.readFileSync(new URL(`../lib/__fixtures__/beforeinfo/beforeinfo-${name}.html`, import.meta.url), "utf8");
const FULL = html("2026-09-20-12-01-parts-f");
const BEFORE = html("2026-09-21-10-08-before-exhibition");
const NIGHT = new Date("2026-12-08T15:00:00Z"); // JST 12/9 00:00
const PATH_KEY = "host:boatrace.jp/owpc/pc/race/beforeinfo";

function harness({ targets = {}, tried = 0, page = () => ({ status: 200, body: FULL }), mode = "live", cursor, now = NIGHT, failures = 0, stepMs = 0, columns = true } = {}) {
  const calls = { urls: [], progress: [], extra: [], off: [] };
  const io = {
    countTriedSince: async (_c, _s, until) => (until ? 0 : tried),
    listRetries: async () => [],
    listTargets: async (_c, date) => ({ targets: (targets[date] ?? []).map((raceId) => ({ raceId, prev: null })), raceCount: (targets[date] ?? []).length || 1 }),
    hasBeforeinfoColumns: async () => columns,
    upsertProgress: async (_c, row) => calls.progress.push(row),
    writeKbExtra: async (_c, rows) => (calls.extra.push(rows), 1 + rows.boats.length),
    setModeOff: async (_c, _job, reason) => calls.off.push(reason),
    listStoredRaceIds: async (_c, date) => [`${date}-12-01`, `${date}-12-02`, `${date}-12-03`, `${date}-12-04`, `${date}-12-05`],
    listStoredRows: async () => [{ boat_number: 5, exhibition_time: 7.11, start_timing: 0.03, start_flag: "F", exhibition_course: 5, tilt: -0.5, parts_changed: ["電気", "キャブ"], is_absent: false }],
    listKbRaces: async (_c, date) => [`${date}-12-01`],
    listKbBoats: async () => [],
  };
  let t = now.getTime();
  const politeFetch = async (url) => {
    calls.urls.push(url);
    t += stepMs;
    const p = page(url);
    if (p.throw) throw p.throw;
    return { status: p.status, text: async () => p.body ?? "" };
  };
  const ctx = { mode, now: () => new Date(t), politeFetch, client: {}, state: { cursor, consecutive_failures: failures }, shouldStop: () => false };
  return { run: () => runBeforeinfoBackfill(ctx, { io, pacer: { wait: async () => {} } }), calls };
}

const at = (date, extra = {}) => ({ date, order: "desc", ...extra });
const ids = (date, n) => Array.from({ length: n }, (_, i) => `${date}-${String((i % 24) + 1).padStart(2, "0")}-${String(Math.floor(i / 24) + 1).padStart(2, "0")}`);

test("取らない時: 窓の外・racer_profiles の朝・今夜を止めた夜・上限・列が無い", async () => {
  const cases = [
    { now: new Date("2026-12-08T03:00:00Z") },
    { now: new Date("2026-12-08T20:00:00Z") }, // JST 05:00
    { now: new Date("2026-12-01T18:30:00Z") }, // JST 12/2 03:30（racer_profiles）
    { cursor: at("2025-12-02", { stoppedNight: "2026-12-08" }) },
    { tried: 1000 },
    { columns: false },
  ];
  for (const opts of cases) {
    const h = harness({ targets: { "2025-12-02": ["2025-12-02-02-01"] }, ...opts });
    const res = await h.run();
    assert.equal(h.calls.urls.length, 0, JSON.stringify(opts));
    assert.ok(res.report.skipped, JSON.stringify(opts));
  }
});

test("窓は JST 22:00〜00:55（21:55・00:55・01:00・04:45 は取らず、22:00・22:30・00:50 は取る。01:00〜 は段4・段2a）", async () => {
  for (const [iso, want] of [["2026-12-08T12:55:00Z", false], ["2026-12-08T13:00:00Z", true], ["2026-12-08T13:30:00Z", true], ["2026-12-08T15:50:00Z", true], ["2026-12-08T15:55:00Z", false], ["2026-12-08T16:00:00Z", false], ["2026-12-08T19:45:00Z", false]]) {
    const h = harness({ now: new Date(iso), cursor: at("2025-12-02"), targets: { "2025-12-02": ["2025-12-02-02-01"] } });
    await h.run();
    assert.equal(h.calls.urls.length > 0, want, iso);
  }
});

test("取る向きの印の無い cursor（旧コードの保存）は取らずに知らせる", async () => {
  const h = harness({ cursor: { date: "2019-04-01" }, targets: { "2019-04-01": ["2019-04-01-02-01"] } });
  const res = await h.run();
  assert.equal(h.calls.urls.length, 0);
  assert.equal(res.report.skipped, "cursor_order_mismatch");
  assert.equal(res.report.alerts[0].key, "cursor_order");
});

test("200 は書いて done、艇の無いページは no_file で続け、尽きたら前の日へ（新しい日から取る）", async () => {
  const day = ["2025-12-02-02-01", "2025-12-02-02-02", "2025-12-02-02-03"];
  const h = harness({ cursor: at("2025-12-02"), targets: { "2025-12-02": day, "2025-12-01": ["2025-12-01-02-01"] }, page: (u) => (u.includes("rno=2&") ? { status: 200, body: "<html></html>" } : { status: 200, body: FULL }) });
  const res = await h.run();
  assert.deepEqual(h.calls.progress.map((r) => r.status), ["done", "no_file", "done", "done"]);
  assert.equal(h.calls.extra.length, 3);
  assert.equal(h.calls.extra[0].boats[0].source, "beforeinfo");
  assert.ok(h.calls.urls[0].startsWith("https://www.boatrace.jp/owpc/pc/race/beforeinfo?rno=1&jcd=02&hd=20251202"));
  assert.ok(res.cursor.date < "2019-04-01", "新しい日から kb の始まりまで進み終える");
  assert.equal(h.calls.off.length, 0);
});

test("403（パスのブレーカー）は off、cursor を残し台帳を変えない", async () => {
  const h = harness({ cursor: at("2025-12-02"), targets: { "2025-12-02": ["2025-12-02-02-01"] }, page: () => ({ throw: new BreakerOpenError(PATH_KEY, Date.now() + 1800000) }) });
  const res = await h.run();
  assert.ok(res.report.selfStopped);
  assert.notEqual(res.outcome, "error");
  assert.equal(res.cursor.date, "2025-12-02");
  assert.equal(h.calls.off.length, 1);
  assert.equal(h.calls.progress.length, 0);
});

test("ホストのブレーカー・429 は今夜を止める", async () => {
  for (const page of [() => ({ throw: new BreakerOpenError("host:boatrace.jp", Date.now() + 1800000) }), () => ({ status: 429 })]) {
    const h = harness({ cursor: at("2025-12-02"), targets: { "2025-12-02": ["2025-12-02-02-01"] }, page });
    const res = await h.run();
    assert.equal(res.cursor.stoppedNight, "2026-12-08");
    assert.equal(h.calls.progress.length, 0);
    assert.equal(h.calls.off.length, 0);
    assert.equal(res.cursor.ramp.stopped, true);
  }
});

test("5xx は error、続けて3回目は off", async () => {
  const opts = { cursor: at("2025-12-02"), targets: { "2025-12-02": ["2025-12-02-02-01"] }, page: () => ({ status: 500 }) };
  assert.equal((await harness(opts).run()).outcome, "error");
  const h = harness({ ...opts, failures: 2 });
  assert.ok((await h.run()).report.selfStopped);
  assert.equal(h.calls.off.length, 1);
});

test("スタート展示のあるページが無い日が2日続けば off", async () => {
  const h = harness({ cursor: at("2025-12-02"), targets: { "2025-12-02": ids("2025-12-02", 24), "2025-12-01": ids("2025-12-01", 24), "2025-11-30": ids("2025-11-30", 1) }, page: () => ({ status: 200, body: BEFORE }) });
  const res = await h.run();
  assert.ok(res.report.selfStopped);
  assert.equal(h.calls.progress.length, 48);
  assert.equal(h.calls.off.length, 1);
});

test("1起動は240秒を過ぎたら新しい1件を始めない", async () => {
  const h = harness({ cursor: at("2025-12-02"), targets: { "2025-12-02": ids("2025-12-02", 30) }, stepMs: 60000 });
  await h.run();
  assert.equal(h.calls.urls.length, 4);
});

test("shadow は V0 を数え、データの表に書かない", async () => {
  const h = harness({ mode: "shadow" });
  const res = await h.run();
  assert.ok(h.calls.urls.length > 0);
  assert.equal(h.calls.extra.length + h.calls.progress.length, 0);
  assert.equal(res.cursor.v0.phase, "a");
  assert.equal(res.cursor.v0.a.cols.start_timing.match, res.cursor.v0.a.races);
  assert.ok(res.report.v0.verdicts.start_timing);
});
