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

globalThis.fetch = async (input) => {
  const url = new URL(String(input?.url ?? input));
  assert.equal(url.origin, ORIGIN, "偽の宛先の外へは読まない");
  const read = `${url.pathname}${url.search}`;
  (requests.getStore()?.reads ?? outside).push(read);
  await new Promise((resolve) => setImmediate(resolve));
  const table = url.pathname.split("/").at(-1);
  const rows =
    table === "venue_motor_stats"
      ? [{ venue_code: 12, motor_number: 1, scraped_date: "2026-01-01", top2_rate: generation }]
      : [{ racer_id: generation, name: "a", birth_date: "2000-01-01", sex: 1 }];
  const one = url.searchParams.get("limit") === "1";
  if (failing) return new Response(JSON.stringify({ message: "down" }), { status: 500 });
  return new Response(JSON.stringify(one ? rows.slice(0, 1) : rows), {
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
