// 直前情報の過去分（段3）のジョブ（scripts/lib/beforeinfoBackfill/job.js）が、窓・上限・止め方を設計 beforeinfo-backfill.md §4・§5 どおりに守ることを守る
// - 窓の外（racer_profiles の朝の 03:00 以降を含む）・今夜を止めた夜・今夜の上限・db-draft §3.2 の列が無いときは、1件も取らない
// - 200 は kb_archive_extra に書いて台帳 done、艇の無いページは no_file で続ける、日の対象が尽きたら次の日へ進む
// - 403（パスのブレーカーの BreakerOpenError）はジョブ自身を off にし、outcome ok で cursor を残す（台帳は変えない）
// - ホストのブレーカー・429 は台帳を変えず今夜を止める。5xx は error、consecutive_failures を足して3回で off
// - スタート展示のあるページが無い日（対象24件以上）が2日続けば off
// - shadow は V0: 本体の行と比べて cursor.v0 に数え、どのデータの表にも書かない
// - 1起動は始めから240秒を過ぎたら新しい1件を始めない。レジストリの行は maxDuration 300・リース300以上・beforeinfo のブレーカーを見る
// 外部接続なし（取得・DB は差し替え）
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { runBeforeinfoBackfill } from "../lib/beforeinfoBackfill/job.js";
import { BreakerOpenError } from "../lib/scrapeJobs/circuitBreaker.js";
import { BACKFILL_JOB_DEFS } from "../lib/scrapeJobs/registryParts.js";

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

const at = (date, extra = {}) => ({ date, ...extra });
const ids = (date, n) => Array.from({ length: n }, (_, i) => `${date}-${String((i % 24) + 1).padStart(2, "0")}-${String(Math.floor(i / 24) + 1).padStart(2, "0")}`);

test("取らない時: 窓の外・racer_profiles の朝・今夜を止めた夜・上限・列が無い", async () => {
  const cases = [
    { now: new Date("2026-12-08T03:00:00Z") },
    { now: new Date("2026-12-08T20:00:00Z") }, // JST 05:00
    { now: new Date("2026-12-01T18:30:00Z") }, // JST 12/2 03:30（racer_profiles）
    { cursor: at("2019-04-01", { stoppedNight: "2026-12-08" }) },
    { tried: 500 },
    { columns: false },
  ];
  for (const opts of cases) {
    const h = harness({ targets: { "2019-04-01": ["2019-04-01-02-01"] }, ...opts });
    const res = await h.run();
    assert.equal(h.calls.urls.length, 0, JSON.stringify(opts));
    assert.ok(res.report.skipped, JSON.stringify(opts));
  }
});

test("200 は書いて done、艇の無いページは no_file で続け、尽きたら次の日へ", async () => {
  const day = ["2019-04-01-02-01", "2019-04-01-02-02", "2019-04-01-02-03"];
  const h = harness({ cursor: at("2019-04-01"), targets: { "2019-04-01": day, "2019-04-02": ["2019-04-02-02-01"] }, page: (u) => (u.includes("rno=2&") ? { status: 200, body: "<html></html>" } : { status: 200, body: FULL }) });
  const res = await h.run();
  assert.deepEqual(h.calls.progress.map((r) => r.status), ["done", "no_file", "done", "done"]);
  assert.equal(h.calls.extra.length, 3);
  assert.equal(h.calls.extra[0].boats[0].source, "beforeinfo");
  assert.ok(h.calls.urls[0].startsWith("https://www.boatrace.jp/owpc/pc/race/beforeinfo?rno=1&jcd=02&hd=20190401"));
  assert.ok(res.cursor.date > "2025-12-02", "kb の終わりまで進み終える");
  assert.equal(h.calls.off.length, 0);
});

test("403（パスのブレーカー）は off、cursor を残し台帳を変えない", async () => {
  const h = harness({ cursor: at("2019-04-01"), targets: { "2019-04-01": ["2019-04-01-02-01"] }, page: () => ({ throw: new BreakerOpenError(PATH_KEY, Date.now() + 1800000) }) });
  const res = await h.run();
  assert.ok(res.report.selfStopped);
  assert.notEqual(res.outcome, "error");
  assert.equal(res.cursor.date, "2019-04-01");
  assert.equal(h.calls.off.length, 1);
  assert.equal(h.calls.progress.length, 0);
});

test("ホストのブレーカー・429 は今夜を止める", async () => {
  for (const page of [() => ({ throw: new BreakerOpenError("host:boatrace.jp", Date.now() + 1800000) }), () => ({ status: 429 })]) {
    const h = harness({ cursor: at("2019-04-01"), targets: { "2019-04-01": ["2019-04-01-02-01"] }, page });
    const res = await h.run();
    assert.equal(res.cursor.stoppedNight, "2026-12-08");
    assert.equal(h.calls.progress.length, 0);
    assert.equal(h.calls.off.length, 0);
    assert.equal(res.cursor.ramp.stopped, true);
  }
});

test("5xx は error、続けて3回目は off", async () => {
  const opts = { cursor: at("2019-04-01"), targets: { "2019-04-01": ["2019-04-01-02-01"] }, page: () => ({ status: 500 }) };
  assert.equal((await harness(opts).run()).outcome, "error");
  const h = harness({ ...opts, failures: 2 });
  assert.ok((await h.run()).report.selfStopped);
  assert.equal(h.calls.off.length, 1);
});

test("スタート展示のあるページが無い日が2日続けば off", async () => {
  const h = harness({ cursor: at("2019-04-01"), targets: { "2019-04-01": ids("2019-04-01", 24), "2019-04-02": ids("2019-04-02", 24), "2019-04-03": ids("2019-04-03", 1) }, page: () => ({ status: 200, body: BEFORE }) });
  const res = await h.run();
  assert.ok(res.report.selfStopped);
  assert.equal(h.calls.progress.length, 48);
  assert.equal(h.calls.off.length, 1);
});

test("1起動は240秒を過ぎたら新しい1件を始めない", async () => {
  const h = harness({ cursor: at("2019-04-01"), targets: { "2019-04-01": ids("2019-04-01", 30) }, stepMs: 60000 });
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

test("レジストリの行: 300秒・リースは maxDuration 以上（下回ると起動が重なり速さが2倍）・beforeinfo のブレーカーを見る", () => {
  const def = BACKFILL_JOB_DEFS.beforeinfo_backfill;
  assert.equal(def.maxDurationSec, 300);
  assert.ok(def.leaseSec >= def.maxDurationSec);
  assert.deepEqual(def.breakerUrls, ["https://www.boatrace.jp/owpc/pc/race/beforeinfo"]);
});
