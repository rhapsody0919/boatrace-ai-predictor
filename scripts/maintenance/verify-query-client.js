#!/usr/bin/env node
/**
 * TanStack Query の控えが、今の画面の動き（失敗はすぐ出す・圏外でも失敗にする・値を捨てない・戻った時に勝手に読み直さない・更新で読み直す）を保つことを守る
 *
 * DB・.env は要らない。使い方: node scripts/maintenance/verify-query-client.js
 */
import { mock } from "node:test";
import { createServer } from "vite";

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
  if (!ok) failed += 1;
};

const vite = await createServer({ appType: "custom", envDir: "scripts/maintenance/no-env", logLevel: "error", server: { middlewareMode: true, hmr: false, watch: null } });
try {
  // window が無いと TanStack はサーバーの既定（取り直さない・捨てない）になるので、画面と同じ条件にしてから読む
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  const { QueryObserver, onlineManager, focusManager } = await vite.ssrLoadModule("@tanstack/react-query");
  // パスは src/ から書く（どの製品のファイルを守る verify かを guard-weakening が読む）
  const load = (path) => vite.ssrLoadModule(`/${path}`);
  const { createAppQueryClient, refreshOnClearCache } = await load("src/config/queryClient.js");
  const { clearCache, withCache, onClearCache } = await load("src/services/cacheQueries.js");
  console.log = ((write) => (line) => (String(line).startsWith("[Cache") ? undefined : write(line)))(console.log.bind(console));
  console.warn = () => {}; // Node に localStorage が無い事の知らせは出さない

  mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.parse("2027-01-02T12:00:00+09:00") });
  const settle = async () => {
    for (let i = 0; i < 50; i += 1) await new Promise((done) => setImmediate(done));
  };
  const watch = (client, queryKey, queryFn) => {
    const observer = new QueryObserver(client, { queryKey, queryFn });
    const stop = observer.subscribe(() => {});
    return { observer, stop };
  };

  const client = createAppQueryClient();
  client.mount();
  let calls = 0;
  const bad = watch(client, ["bad"], async () => {
    calls += 1;
    throw new Error("down");
  });
  await settle();
  check("失敗は取り直さず、すぐ失敗にする", calls === 1 && bad.observer.getCurrentResult().isError, `${calls}回`);

  onlineManager.setOnline(false);
  let offlineCalls = 0;
  watch(client, ["offline"], async () => (offlineCalls += 1));
  await settle();
  check("圏外でも取りに行く（止めたまま待たない）", offlineCalls === 1, `${offlineCalls}回`);
  onlineManager.setOnline(true);
  await settle();

  const kept = watch(client, ["kept"], async () => "値");
  await settle();
  kept.stop();
  mock.timers.tick(60 * 60 * 1000);
  check("画面を離れて1時間たっても値を捨てない", client.getQueryData(["kept"]) === "値");

  let reads = 0;
  watch(client, ["resume"], async () => (reads += 1));
  await settle();
  focusManager.setFocused(false);
  focusManager.setFocused(true);
  await settle();
  check("タブに戻った時に読み直さない", reads === 1, `${reads}回`);
  onlineManager.setOnline(false);
  onlineManager.setOnline(true);
  await settle();
  check("回線が戻った時に読み直さない", reads === 1, `${reads}回`);

  refreshOnClearCache(client, onClearCache);
  let source = "古い";
  const read = () => withCache("verify-query-client", async () => source, 60_000);
  const cached = watch(client, ["cached"], read);
  await settle();
  source = "新しい";
  clearCache();
  await settle();
  check("更新の操作で、控えが消えた後の値を読み直す", cached.observer.getCurrentResult().data === "新しい", cached.observer.getCurrentResult().data);
  client.clear();
  client.unmount();
} finally {
  mock.timers.reset();
  await vite.close();
}
process.exit(failed ? 1 : 0);
