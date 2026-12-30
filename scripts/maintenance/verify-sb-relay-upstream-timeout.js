#!/usr/bin/env node
/**
 * 中継（/api/sb）が、応答しない・本文の途中で止まる Supabase を時間切れで切り、印つきの 504 を返して画面が直に読み直さないことを守る（ADR-0116 決定4）。
 *
 * 守るもの:
 * - 時間切れは 504・no-store・x-sb-relay-upstream: 504。直の読みは0回。上流の接続も閉じる
 * - 5xx の本文が止まる時は、今までの 5xx の失敗（502・上流の status の印）
 * - 時間内の応答（本文が少し遅れる物も）と 5xx は今までどおり
 * - 既定の時間切れは匿名の statement_timeout（3秒）より長く、Edge の応答開始の上限（25秒）より短い
 * 偽の上流は globalThis.fetch の差し替えで、本物と同じく signal の abort で応答の待ちと本文の読みを失敗させる。
 */
import { createRelayHandler, UPSTREAM_TIMEOUT_MS } from "../../api/_lib/sbRelay.js";
import { createRelayFetch } from "../../src/pure/relayFetch.js";

const TIMEOUT_MS = 300;
const HANG_MS = 3000; // これまでに応答が無ければ、時間切れが効いていない

const failures = [];
let checked = 0;
function check(label, actual, expected) {
  checked += 1;
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(`${label}: 期待 ${JSON.stringify(expected)} / 実際 ${JSON.stringify(actual)}`);
  }
}

const SB = "https://example.supabase.test";
process.env.VITE_SUPABASE_URL = SB;
process.env.VITE_SUPABASE_ANON_KEY = "anon-test-key";

let mode = "ok";
let upstreamSignal = null;
const JSON_TYPE = { "content-type": "application/json" };
const encode = (text) => new TextEncoder().encode(text);
const onAbort = (signal, listener) => signal?.addEventListener("abort", listener, { once: true });
const abortError = () => new DOMException("This operation was aborted", "AbortError");

/** 本文の先頭だけ返して止まる。slow は少し後に続きを返し、ほかは abort で error になる */
function partialBody(signal, slow) {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encode('[{"code":'));
      onAbort(signal, () => controller.error(abortError()));
      if (!slow) return;
      setTimeout(() => {
        if (signal?.aborted) return;
        controller.enqueue(encode("1}]"));
        controller.close();
      }, TIMEOUT_MS / 4);
    },
  });
}

globalThis.fetch = (url, init) => {
  const signal = init?.signal;
  upstreamSignal = signal ?? null;
  if (mode === "silent") return new Promise((_, reject) => onAbort(signal, () => reject(abortError())));
  const status = mode.startsWith("5xx") ? 503 : 200;
  let body = partialBody(signal, mode === "slow");
  if (mode === "ok") body = '[{"code":1}]';
  if (mode === "5xx") body = '{"code":"57014"}';
  return Promise.resolve(new Response(body, { status, headers: JSON_TYPE }));
};
console.error = () => {}; // 関数が出す失敗のログ（期待した失敗）を出さない

const RELAY = "https://www.boat-ai.jp/api/sb";
const handler = createRelayHandler("table", "sbRelayTable", { timeoutMs: TIMEOUT_MS });
let directCalls = 0;
const screenFetch = createRelayFetch(
  async (url, init) => {
    if (String(url).startsWith(RELAY)) return handler(new Request(String(url), init));
    directCalls += 1;
    return new Response("[]", { status: 200, headers: JSON_TYPE });
  },
  RELAY,
  () => {},
);

/** 画面の fetch で1回読む。関数が返らない・例外で落ちるのも結果にする */
async function read(nextMode) {
  mode = nextMode;
  directCalls = 0;
  upstreamSignal = null;
  let timer;
  const hang = new Promise((resolve) => (timer = setTimeout(() => resolve("返らない"), HANG_MS)));
  try {
    const res = await Promise.race([screenFetch(`${SB}/rest/v1/venues`, {}), hang]);
    if (res === "返らない") return { got: [res], text: "" };
    const text = await res.text();
    const got = [res.status, res.headers.get("x-sb-relay-upstream"), res.headers.get("cache-control")?.startsWith("public") ? "public" : res.headers.get("cache-control")];
    return { got, text };
  } catch (error) {
    return { got: [`例外 ${error.name}`], text: "" };
  } finally {
    clearTimeout(timer);
  }
}

for (const [label, nextMode, expected] of [
  ["応答しない", "silent", [504, "504", "no-store"]],
  ["本文の途中で止まる", "stall", [504, "504", "no-store"]],
  ["5xx の本文が止まる", "5xx-stall", [502, "503", "no-store"]],
  ["普通", "ok", [200, null, "public"]],
  ["本文が少し遅れる", "slow", [200, null, "public"]],
  ["5xx", "5xx", [502, "503", "no-store"]],
]) {
  const { got, text } = await read(nextMode);
  check(`${label}: status・印・Cache-Control`, got, expected);
  check(`${label}: 直の読み`, directCalls, 0);
  if (expected[0] === 504) {
    check(`${label}: 接続先を出さない`, text.includes("supabase"), false);
    check(`${label}: 上流への要求を止める`, upstreamSignal?.aborted ?? false, true);
  }
}
check("既定の時間切れの範囲", UPSTREAM_TIMEOUT_MS > 3000 && UPSTREAM_TIMEOUT_MS < 25000, true);

if (failures.length > 0) {
  process.stdout.write(`verify-sb-relay-upstream-timeout: ${failures.length}/${checked} 件が期待と違う\n`);
  for (const f of failures) process.stdout.write(`  - ${f}\n`);
  process.exit(1);
}
console.log(`verify-sb-relay-upstream-timeout: OK（${checked} 件）`);
process.exit(0);
