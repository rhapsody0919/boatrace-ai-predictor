// レース詳細の束: 要求ごとの控えを使うと、続けて・同時に作っても読みが欠けず、他の要求の読みや前の値が混ざらないことを守る
// データ層の関数を偽の応答で呼び、要求ごとに出た読みを比べる（本番にも .env にも触れない）
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { createServer } from "vite";

const ORIGIN = "http://supabase.invalid";
const requests = new AsyncLocalStorage();
let generation = 1;

globalThis.fetch = async (input) => {
  const url = new URL(String(input?.url ?? input));
  assert.equal(url.origin, ORIGIN, "偽の宛先の外へは読まない");
  requests.getStore()?.reads.add(`${url.pathname}${url.search}`);
  await new Promise((resolve) => setImmediate(resolve));
  const table = url.pathname.split("/").at(-1);
  const rows =
    table === "venue_motor_stats"
      ? [{ venue_code: 12, motor_number: 1, scraped_date: "2026-01-01", top2_rate: generation }]
      : [{ racer_id: generation, name: "a", birth_date: "2000-01-01", sex: 1 }];
  const one = url.searchParams.get("limit") === "1";
  return new Response(JSON.stringify(one ? rows.slice(0, 1) : rows), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
};
const realLog = console.log;
console.log = () => {};
console.warn = () => {};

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
  core.setRequestScope(() => requests.getStore() ?? null);

  // 1件の要求が使う読み: withCache を通る物と、withCache の外の相乗り（場のモーターの行）
  const build = (motorNumber) => {
    const store = { reads: new Set(), memory: new Map(), inflight: new Map() };
    return requests.run(store, async () => {
      const [stats, racers] = await Promise.all([
        motor.getVenueMotorStats(12, motorNumber),
        racer.getAllRacersLite(),
      ]);
      return { reads: [...store.reads].sort(), stats, racers };
    });
  };

  const alone = await build(1);
  assert.equal(alone.reads.length, 3, `1件の読みは3本のはず: ${alone.reads.join(" ")}`);

  const again = await build(1);
  assert.deepEqual(again.reads, alone.reads, "続けて作ると読みが欠けた");

  const [first, second] = await Promise.all([build(1), build(1)]);
  assert.deepEqual(first.reads, alone.reads, "同時に作ると読みが欠けた（1件目）");
  assert.deepEqual(second.reads, alone.reads, "同時に作ると読みが欠けた（2件目）");

  const [one, two] = await Promise.all([build(1), build(2)]);
  assert.deepEqual(one.reads, alone.reads, "別の引数の要求と混ざった（1件目）");
  assert.deepEqual(two.reads, alone.reads, "別の引数の要求と混ざった（2件目）");

  generation = 2;
  const later = await build(1);
  assert.equal(later.racers[0].racer_id, 2, "前の要求の値が出た");
} finally {
  await vite.close();
}
realLog("OK: 要求ごとの控えは、続けて・同時に作っても欠け0・混入0");
process.exit(0);
