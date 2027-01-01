// 結果のページの気象の取り直し（段2a）のジョブ（scripts/lib/raceresultBackfill/job.js）が、窓・上限・止め方・書き方を設計 weather-racelist-backfill.md §3〜§6 どおりに守ることを守る
// - 窓の外（02:55・04:50・23:00）・racer_profiles の朝（12/2 03:30）・今夜を止めた夜・上限・書き先の表が無いときは1件も取らない。03:00 と 04:45 は取る
// - 200 で気象が読めれば race_result_weather に1行を書き台帳 done、読めなければ書かず retry、続けて24件で off。日が尽きたら前の日へ、2025-12-03 より前は取らない
// - 403（パスのブレーカーの BreakerOpenError）は off、ホストのブレーカー・429 は今夜を止める、5xx は error で3回目に off
// - shadow は V0: 本体の行と比べて cursor.v0 に数え、どの表にも書かない
// - 1起動は始めから240秒を過ぎたら新しい1件を始めない
// 外部接続なし（取得・DB は差し替え）
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { runRaceresultBackfill } from "../lib/raceresultBackfill/job.js";
import { BreakerOpenError } from "../lib/scrapeJobs/circuitBreaker.js";

const fixture = (name) => fs.readFileSync(new URL(`../lib/__fixtures__/raceresult/${name}`, import.meta.url), "utf8");
const WITH_WEATHER = fixture("raceresult-2025-12-11-17-01-dead-heat-1st.html");
const NO_WEATHER = fixture("raceresult-unpublished-2026-09-25-05-01.html");
const NIGHT = new Date("2026-12-09T18:00:00Z"); // JST 12/10 03:00
const PATH_KEY = "host:boatrace.jp/owpc/pc/race/raceresult";
const STORED = { weather: "晴", wind_direction: "北", wind_speed: 2, wave_height: 1, temperature: 10, water_temperature: 15 };

function harness({ targets = {}, tried = 0, page = () => ({ status: 200, body: WITH_WEATHER }), mode = "live", cursor, now = NIGHT, failures = 0, stepMs = 0, table = true } = {}) {
  const calls = { urls: [], progress: [], weather: [], off: [] };
  const io = {
    countTriedSince: async (_c, _s, until) => (until ? 0 : tried),
    listRetries: async () => [],
    listTargets: async (_c, date) => ({ targets: (targets[date] ?? []).map((raceId) => ({ raceId, prev: null })), raceCount: (targets[date] ?? []).length }),
    hasWeatherTable: async () => table,
    writeWeather: async (_c, row) => (calls.weather.push(row), 1),
    upsertProgress: async (_c, row) => calls.progress.push(row),
    setModeOff: async (_c, _job, reason) => calls.off.push(reason),
    listStoredRaceIds: async (_c, date) => [1, 2, 3, 4, 5, 6].map((r) => `${date}-02-0${r}`),
    listStoredRow: async () => STORED,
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
  return { run: () => runRaceresultBackfill(ctx, { io, pacer: { wait: async () => {} } }), calls };
}

const at = (date, extra = {}) => ({ date, order: "desc", ...extra });
const ids = (date, n) => Array.from({ length: n }, (_, i) => `${date}-${String((i % 24) + 1).padStart(2, "0")}-${String(Math.floor(i / 24) + 1).padStart(2, "0")}`);
const ONE = { "2026-09-18": ["2026-09-18-02-04"] };

test("窓は JST 03:00〜04:50（02:55・04:50・23:00 と racer_profiles の朝は取らず、03:00・04:45 は取る）", async () => {
  for (const [iso, want] of [["2026-12-09T17:55:00Z", false], ["2026-12-09T18:00:00Z", true], ["2026-12-09T19:45:00Z", true], ["2026-12-09T19:50:00Z", false], ["2026-12-09T14:00:00Z", false], ["2026-12-01T18:30:00Z", false]]) {
    const h = harness({ now: new Date(iso), targets: ONE });
    const res = await h.run();
    assert.equal(h.calls.urls.length > 0, want, iso);
    if (!want) assert.equal(res.report.skipped, "outside_window", iso);
  }
});

test("今夜を止めた夜・今夜の上限・書き先の表が無いときは取らない", async () => {
  for (const [opts, why] of [[{ cursor: at("2026-09-18", { stoppedNight: "2026-12-10" }) }, "stopped_tonight"], [{ tried: 1000 }, "nightly_cap"], [{ table: false }, "table_missing"]]) {
    const h = harness({ targets: ONE, ...opts });
    const res = await h.run();
    assert.equal(h.calls.urls.length, 0, why);
    assert.equal(res.report.skipped, why);
  }
});

test("200 は1行を書いて done、尽きたら前の日へ、2025-12-03 より前で終える", async () => {
  const h = harness({ cursor: at("2025-12-04"), targets: { "2025-12-04": ["2025-12-04-02-04"], "2025-12-03": ["2025-12-03-02-04"], "2025-12-02": ["2025-12-02-02-04"] } });
  const res = await h.run();
  assert.deepEqual(h.calls.urls, [
    "https://www.boatrace.jp/owpc/pc/race/raceresult?rno=4&jcd=02&hd=20251204",
    "https://www.boatrace.jp/owpc/pc/race/raceresult?rno=4&jcd=02&hd=20251203",
  ], "2025-12-03 より前は取らない");
  assert.deepEqual(h.calls.progress.map((r) => [r.source, r.unit_id, r.status]), [["raceresult", "2025-12-04-02-04", "done"], ["raceresult", "2025-12-03-02-04", "done"]]);
  assert.deepEqual(h.calls.weather.map((r) => r.race_id), ["2025-12-04-02-04", "2025-12-03-02-04"]);
  assert.ok(h.calls.weather.every((r) => Object.keys(r).sort().join(",") === "fetched_at,race_date,race_id,temperature,water_temperature,wave_height,weather,wind_direction,wind_speed"));
  assert.equal(res.rowsWritten, 2);
});

test("気象が読めないページは retry で書かず、続けて24件で off", async () => {
  const h = harness({ cursor: at("2026-09-18"), targets: { "2026-09-18": ids("2026-09-18", 30) }, page: () => ({ status: 200, body: NO_WEATHER }) });
  const res = await h.run();
  assert.equal(h.calls.urls.length, 24);
  assert.equal(h.calls.weather.length, 0);
  assert.ok(h.calls.progress.every((r) => r.status === "retry"));
  assert.match(h.calls.off[0], /24件続きました/);
  assert.equal(res.outcome, undefined);
  assert.equal(res.cursor.retryStreak, 24);
});

test("403 は off（台帳は変えない）、ホストのブレーカー・429 は今夜を止める、5xx は3回目に off", async () => {
  const breaker = (key) => () => ({ throw: new BreakerOpenError(key, Date.now() + 60000) });
  const cases = [
    { page: breaker(PATH_KEY), off: /raceresult が拒否されました/, stopped: true, night: undefined },
    { page: breaker("host:boatrace.jp"), off: null, stopped: undefined, night: "2026-12-10" },
    { page: () => ({ status: 429 }), off: null, stopped: undefined, night: "2026-12-10" },
  ];
  for (const c of cases) {
    const h = harness({ targets: ONE, page: c.page });
    const { cursor } = await h.run();
    assert.equal(h.calls.progress.length, 0, "台帳は変えない");
    if (c.off) assert.match(h.calls.off[0], c.off);
    else assert.equal(h.calls.off.length, 0);
    assert.equal(c.off ? cursor.ramp.stopped : cursor.stoppedNight, c.off ? c.stopped : c.night);
  }
  const server = (failures) => harness({ targets: ONE, page: () => ({ status: 500 }), failures });
  assert.equal((await server(0).run()).outcome, "error");
  const third = server(2);
  await third.run();
  assert.match(third.calls.off[0], /3回続きました/);
});

test("shadow は V0 を数え、どの表にも書かない", async () => {
  const h = harness({ mode: "shadow", cursor: at("2026-09-18") });
  const res = await h.run();
  assert.equal(h.calls.urls.length, 60, "1起動60件");
  assert.deepEqual([h.calls.weather.length, h.calls.progress.length], [0, 0]);
  assert.equal(res.cursor.v0.night.n, 60);
  assert.equal(res.report.v0.a.races, 60);
  assert.ok(res.report.v0.a.cols.weather, "列ごとに数える");
  assert.ok(h.calls.urls[0].includes("hd=20261001"));
});

test("1起動は始めから240秒を過ぎたら新しい1件を始めない", async () => {
  const h = harness({ cursor: at("2026-09-18"), targets: { "2026-09-18": ids("2026-09-18", 100) }, stepMs: 10000 });
  await h.run();
  assert.equal(h.calls.urls.length, 24);
});

const stoppedAlerts = (res) => res.report.alerts.filter((a) => a.key === "stopped_night");

test("窓の外では stopped_night の知らせを出さない（止めた夜が無く、nightId も null）", async () => {
  // JST 2027-01-02 03:30 は racer_profiles の朝で窓に入らない
  const h = harness({ now: new Date("2027-01-01T18:30:00Z"), targets: ONE });
  const res = await h.run();
  assert.equal(res.report.skipped, "outside_window");
  assert.deepEqual(stoppedAlerts(res), []);
});

test("止めた夜の窓の中では stopped_night の知らせを出す", async () => {
  const h = harness({ cursor: at("2026-09-18", { stoppedNight: "2026-12-10" }), targets: ONE });
  const res = await h.run();
  assert.equal(res.report.skipped, "stopped_tonight");
  assert.equal(stoppedAlerts(res).length, 1);
});
