// レース詳細の束: 要求ごとの控えを使うと、続けて・同時に作っても読みが欠けず、他の要求の読みや前の値が混ざらないことを守る
// データ層の関数を偽の応答で呼び、要求ごとに出た読みを比べる（本番にも .env にも触れない）
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { mock } from "node:test";
import { createServer } from "vite";

const ORIGIN = "http://supabase.invalid";
const requests = new AsyncLocalStorage();
let generation = 1;
let failing = false;
let outside = [];
let fixed = null; // 値まで確かめる節で、表ごとの行を差し替える

globalThis.fetch = async (input, init) => {
  const url = new URL(String(input?.url ?? input));
  assert.equal(url.origin, ORIGIN, "偽の宛先の外へは読まない");
  const read = `${url.pathname}${url.search}`;
  (requests.getStore()?.reads ?? outside).push(read);
  await new Promise((resolve) => setImmediate(resolve));
  const table = url.pathname.split("/").at(-1);
  const rows = fixed && fixed[table]
    ? fixed[table]
    : table === "venue_motor_stats"
      ? [{ venue_code: 12, motor_number: 1, scraped_date: "2026-01-01", top2_rate: generation }]
      : [{ racer_id: generation, name: "a", birth_date: "2000-01-01", sex: 1 }];
  const one = url.searchParams.get("limit") === "1";
  const object = new Headers(input?.headers ?? init?.headers).get("accept")?.includes("vnd.pgrst.object");
  if (failing) return new Response(JSON.stringify({ message: "down" }), { status: 500 });
  return new Response(JSON.stringify(object ? rows[0] : one ? rows.slice(0, 1) : rows), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
};
const realLog = console.log;
console.log = () => {};
console.warn = () => {};
console.error = () => {};

const vite = await createServer({
  configFile: false,
  envDir: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: "custom",
  logLevel: "silent",
  optimizeDeps: { noDiscovery: true, include: [] },
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(ORIGIN),
    "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify("dummy"),
  },
});
try {
  // 読み先は字で書く（guard-weakening が、何を見る verify かをここから拾う）
  const load = (file) => vite.ssrLoadModule(`/${file}`);
  const core = await load("src/services/core.js");
  const motor = await load("src/services/motorQueries3.js");
  const racer = await load("src/services/racerQueries.js");
  await load("src/services/cacheQueries.js");
  core.setRequestScope(() => requests.getStore() ?? null);

  const scope = (work) => {
    const store = { reads: [], memory: new Map(), inflight: new Map() };
    return requests.run(store, async () => ({ value: await work(store), reads: [...store.reads].sort() }));
  };
  // 1件の要求が使う読み: withCache を通る物と、withCache の外の相乗り（場のモーターの行）
  const build = (motorNumber) =>
    scope(() => Promise.all([motor.getVenueMotorStats(12, motorNumber), racer.getAllRacersLite()]));

  // 要求の外の読み（共有の控えに入る）を先に作る。要求の中はこの値を使わない
  generation = 7;
  await motor.getVenueMotorStats(12, 1);
  await racer.getAllRacersLite();
  generation = 1;

  const alone = await build(1);
  assert.equal(alone.reads.length, 3, `1件の読みは3本のはず: ${alone.reads.join(" ")}`);
  assert.equal(alone.value[0].top2Rate, 1);
  assert.equal(alone.value[0].scrapedDate, "2026-01-01");
  assert.equal(alone.value[1][0].racer_id, 1);

  const again = await build(1);
  assert.deepEqual(again.reads, alone.reads, "続けて作ると読みが欠けた");

  const [first, second] = await Promise.all([build(1), build(1)]);
  assert.deepEqual(first.reads, alone.reads, "同時に作ると読みが欠けた（1件目）");
  assert.deepEqual(second.reads, alone.reads, "同時に作ると読みが欠けた（2件目）");

  const [one, two] = await Promise.all([build(1), build(2)]);
  assert.deepEqual(one.reads, alone.reads, "別の引数の要求と混ざった（1件目）");
  assert.deepEqual(two.reads, alone.reads, "別の引数の要求と混ざった（2件目）");
  assert.equal(two.value[0], null, "行の無いモーターは null");

  // 1件の要求の中では今までどおりまとめる: 同じ物は1回、同じ会場の2機は行の読みを共有
  const shared = await scope(async () => {
    const both = await Promise.all([1, 2, 1].map((n) => motor.getVenueMotorStats(12, n)));
    return [both, await motor.getVenueMotorStats(12, 1)];
  });
  assert.equal(shared.reads.length, 2, `要求の中の読みがまとまらない: ${shared.reads.join(" ")}`);
  const dated = await scope(async () => [
    await motor.getVenueMotorStats(12, 1, "2026-02-01"),
    await motor.getVenueMotorStats(12, null),
  ]);
  assert.ok(dated.reads.every((r) => r.includes("lte.2026-02-01")), "時点の上限が読みに入らない");
  assert.equal(dated.value[1], null);

  // 失敗は控えない
  failing = true;
  const broken = await scope(async () => {
    const value = await motor.getVenueMotorStats(12, 1);
    failing = false;
    return [value, await motor.getVenueMotorStats(12, 1)];
  });
  assert.deepEqual(broken.value[0], { fetchFailed: true });
  assert.equal(broken.value[1].top2Rate, 1, "失敗を控えて取り直さない");

  // 要求の控えも、時間が過ぎたら取り直す
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-03-01T00:00:00Z") });
  const aged = await scope(async () => {
    await motor.getVenueMotorStats(12, 1);
    mock.timers.tick(core.CACHE_TTL + 1);
    await motor.getVenueMotorStats(12, 1);
  });
  mock.timers.reset();
  assert.equal(aged.reads.length, 4, "期限の切れた控えを使った");

  generation = 2;
  const later = await build(1);
  assert.equal(later.value[1][0].racer_id, 2, "前の要求の値が出た");

  // 束が呼ぶ読みは、要求の控えの中でも画面と同じ値を返し、1件の要求では1回だけ読む
  const RACE = "2026-02-20-12-01";
  fixed = {
    race_entries: [{ grade: "A1", race_id: RACE, boat_number: 1, win_rate: 6.5, local_win_rate: 5, global_2rate: 40, f_count: 1, motor_number: 3 }],
    race_results: [{ race_id: RACE, rank1: 1, winning_technique: "逃げ" }],
    racer_aggregated_stats: [{ avg_st: 0.15 }],
    racer_period_stats: [{ avg_st: 0.16 }],
    racer_grade_cache: [{ data: [{ racer_id: 1, grade: "B2", win_rate: 3.2 }] }],
    racer_profiles: [{ racer_id: 1, name: "a", birth_date: "2000-01-01", sex: 1 }],
    venues: [{ code: 12, avg_first_win_rate: 0.55 }],
  };
  generation = 1;
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-03-01T03:00:00Z") });
  const screen = () =>
    Promise.all([
      racer.getRacerLatestRow(4001),
      racer.getRacerFormTrend(4001),
      racer.getRacerFormSummary(4001),
      racer.getRacerTechniqueProfile(4001),
      racer.getRacerAggregatedStats(4001),
      racer.getRacerOfficialAvgSt(4001, "2026-03-01"),
      racer.getRacerAllPeriodStats(4001),
      racer.getAllRacersWithGrade(),
      core.fetchVenueWinRateMap(),
    ]);
  const full = await scope(screen);
  const [latest, trend, summary, profile, stats, official, periods, graded, venueRates] = full.value;
  assert.equal(latest.win_rate, 6.5);
  assert.deepEqual(trend, { racer_id: 4001, trend: [{ date: "2026-02-20", win_rate: 6.5, local_win_rate: 5 }] });
  assert.deepEqual(summary, { racer_id: 4001, current_win_rate: 6.5, current_local_win_rate: 5, past_win_rate: 6.5, delta: 0 });
  assert.deepEqual(profile, { racer_id: 4001, win_count: 1, techniques: [{ technique: "逃げ", count: 1, percentage: 100 }] });
  assert.equal(stats.avg_st, 0.15);
  assert.equal(official.avgSt, 0.16);
  assert.deepEqual(periods, [{ avg_st: 0.16 }]);
  assert.deepEqual([graded[0].grade, graded[0].winRate], ["B2", 3.2]);
  assert.deepEqual(venueRates, { 12: 0.55 });
  assert.ok(full.reads.some((r) => r.includes("race_id=gte.2025-12-01")), "90日前からの窓が違う");
  assert.ok(full.reads.some((r) => r.includes("race_id=lte.2025-12-01") ), "90日前の時点が違う");
  assert.deepEqual((await scope(screen)).reads, full.reads, "画面の読みの束が、2件目の要求で欠けた");

  const chunked = await scope(() => core.fetchAllByIn("race_entries", "boat_number", "race_id", [RACE]));
  assert.match(chunked.reads[0], /order=race_id\.asc%2Cboat_number\.asc|order=race_id\.asc,boat_number\.asc/);
  await assert.rejects(() => core.fetchAllByIn("venues", "code", "code", [1]), /並び/);
  assert.deepEqual(core.chunkArray([1, 2, 3], 2), [[1, 2], [3]]);
  assert.equal(core.isPastRace("2026-02-28-12-01"), true);
  assert.equal(core.isPastRace("2026-03-01-12-01"), false);
  assert.equal(core.isPermissionDeniedError({ code: "42501" }), true);
  assert.equal(core.isPermissionDeniedError({ message: "permission denied for table x" }), true);
  assert.equal(core.isPermissionDeniedError({ message: "timeout" }), false);
  assert.equal(core.isPermissionDeniedError(null), false);
  const crossed = core.aggregateRacerCrossStats(
    [
      { venueCode: 12, boatNumber: 2, finish: 1, rank: 1 },
      { venueCode: 12, boatNumber: 1, finish: 4, rank: 4 },
      { venueCode: 1, boatNumber: 1, finish: 1, rank: 1 },
    ],
    { venueCode: 12 },
    "boat",
  );
  assert.deepEqual(crossed.map((r) => [r.key, r.n]), [[1, 1], [2, 1]]);
  failing = true;
  assert.deepEqual((await scope(() => core.fetchVenueWinRateMap())).value, {});
  await assert.rejects(() => scope(() => racer.getRacerLatestRow(4002)));
  failing = false;
  mock.timers.reset();
  fixed = null;

  // 要求の外（画面）は今までどおり1つの控えで、消すと取り直す
  core.clearCache();
  outside = [];
  await motor.getVenueMotorStats(12, 1);
  await motor.getVenueMotorStats(12, 1);
  assert.equal(outside.length, 2, "要求の外で控えが効かない");
  core.clearCache(`venue-motor-stats-12-1`);
  await motor.getVenueMotorStats(12, 1);
  assert.equal(outside.length, 4, "消した控えを使った");
  core.clearCache();
  await motor.getVenueMotorStats(12, 1);
  assert.equal(outside.length, 6, "全部消した後に控えを使った");
} finally {
  await vite.close();
}
realLog("OK: 要求ごとの控えは、続けて・同時に作っても欠け0・混入0");
process.exit(0);
