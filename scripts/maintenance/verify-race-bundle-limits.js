// レース詳細の束（ADR-0122）の口が、同時に作る束の数を超えて作らず、読みを要求の時間より長く待たず、欠けや0件の束を長く控えず、失敗の本文を返さないことを守る
import assert from "node:assert/strict";
import { createRaceBundleHandler, MAX_BUILDS } from "../../api/_lib/raceBundleHandler.js";
import { runBundleRequest } from "../../api/_lib/raceBundleContext.js";

console.warn = console.error = () => {};
const ORIGIN = "http://supabase.invalid";
process.env.VITE_SUPABASE_URL = ORIGIN;
process.env.VITE_SUPABASE_ANON_KEY = "anon-dummy";

let status = 200;
let delayMs = 0;
globalThis.fetch = async () => {
  await new Promise((resolve) => setTimeout(resolve, delayMs));
  return new Response(status === 200 ? "[]" : JSON.stringify({ code: "57014", message: "secret" }), { status });
};

const built = [];
let next = {};
let gate = null;
const handle = createRaceBundleHandler({
  maxQueue: 0, // 順番待ちは verify-race-bundle-queue.js が見る
  today: () => "2026-03-02",
  build: async (raceId) => {
    built.push(raceId);
    await gate;
    return { reads: new Map(), refused: [], timedOut: false, failed: false, error: null, ...next };
  },
});
const get = (raceId, part = "first") => handle("GET", `?race_id=${raceId}&part=${part}`, "http://localhost:1");
const race = (n) => `2026-02-01-12-${String(n).padStart(2, "0")}`;

// 同時に作る束は上限まで。超えた分は作らずに 503。同じ束の相乗りは数えず、空けばまた作る
let open;
gate = new Promise((resolve) => (open = resolve));
const running = Array.from({ length: MAX_BUILDS }, (_, i) => get(race(i + 1)));
assert.deepEqual(await get(race(MAX_BUILDS + 1)), { status: 503, cache: "no-store", body: '{"code":"BUSY"}' });
running.push(get(race(1)));
assert.equal(built.length, MAX_BUILDS);
open();
assert.ok((await Promise.all(running)).every((r) => r.status === 200));
assert.equal((await get(race(MAX_BUILDS + 1))).status, 200, "空いた後も 503");
assert.equal(MAX_BUILDS, 4, "上限を変えるなら、DB への同時の読みの根拠を注釈に書き直す");

// 結果がまだ入っていない過去のレースは15秒。ほかのレースの0件・結果でない表の0件は長いまま
const rows = (table, raceId, text = "[]") => new Map([[`GET /rest/v1/${table}?race_id=eq.${raceId}&select=* `, { status: 200, text }]]);
const cacheOf = async (raceId, reads) => {
  next = { reads };
  return (await get(raceId)).cache;
};
assert.match(await cacheOf("2026-02-02-12-01", rows("race_odds_final", "2026-02-02-12-01")), /s-maxage=15,/);
assert.match(await cacheOf("2026-02-02-12-02", rows("race_start_timings", "2026-02-02-12-02")), /s-maxage=15,/);
assert.match(await cacheOf("2026-02-02-12-03", rows("race_odds_final", "2026-02-02-12-03", "[1]")), /s-maxage=21600/);
assert.match(await cacheOf("2026-02-02-12-04", rows("race_odds_final", "2026-02-02-12-09")), /s-maxage=21600/);
assert.match(await cacheOf("2026-02-02-12-05", rows("motor_maintenance", "2026-02-02-12-05")), /s-maxage=21600/);

// 束に入らない読みが失敗した束は控えない
next = { failed: true };
assert.equal((await get("2026-02-03-12-01")).cache, "no-store");

// 失敗の本文は code だけ。4xx は束に入れない（画面が直に読む）
const body = (code) => JSON.stringify({ code, message: "secret", details: "secret", hint: "secret" });
next = {
  reads: new Map([
    ["a", { status: 500, text: body("57014") }],
    ["b", { status: 502, text: "<html>secret</html>" }],
    ["c", { status: 400, text: body("42703") }],
    ["d", { status: 500, text: body("secret sql") }],
  ]),
};
const failed = await get("2026-02-03-12-02");
assert.ok(!failed.body.includes("secret"), failed.body);
assert.deepEqual(JSON.parse(failed.body).entries, {
  a: [500, { message: "upstream 500", code: "57014" }],
  b: [502, { message: "upstream 502" }],
  d: [500, { message: "upstream 500" }],
});

// 読みの層: 画面と同じ client から読む
const { supabase } = await import("../../src/services/supabaseClient.js");
const run = (work, deadlineMs = 5000) =>
  runBundleRequest({ origin: "http://site.invalid", supabaseOrigin: ORIGIN, deadlineMs }, work);

// DB が応答しなくても、要求の残り時間より長く待たない（束をまたぐ読みも）
delayMs = 1500;
const started = Date.now();
const late = await run(() => supabase.from("racer_profiles").select("racer_id,name,branch"), 100);
assert.ok(Date.now() - started < 1000, `応答しない読みを待ち続けた（${Date.now() - started}ms）`);
assert.equal(late.timedOut, true);
assert.deepEqual([...late.reads.values()].map((r) => r.status), [504]);

// single()・件数の読みの失敗は印が付く。0行（406）は失敗でない
delayMs = 0;
const shaped = (query) => run(() => query().then(null, () => null));
status = 500;
assert.equal((await shaped(() => supabase.from("venues").select("code", { count: "exact" }))).failed, true);
assert.equal((await shaped(() => supabase.from("venues").select("code").single())).failed, true);
status = 406;
assert.equal((await shaped(() => supabase.from("venues").select("code").single())).failed, false);
status = 200;
assert.equal((await shaped(() => supabase.from("venues").select("code", { count: "exact" }))).failed, false);

console.log("OK: 束の口の上限・待ち・控え");
process.exit(0);
