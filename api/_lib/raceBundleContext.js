/**
 * 束を作る間の、要求ごとの文脈（ADR-0122 決定2・3）。global の fetch を1回だけ包み、束の要求の中で出た読みだけを扱う。
 * - Supabase の表の GET と、名指しした読みの RPC だけを通し、結果を鍵ごとに控える。ほかは拒む
 * - 相対 URL の /api/predictions は自サイトへの内部の呼び出しにする（束には入れない）
 * - 読みの失敗はここで数える（呼んだ関数が値で返す失敗があるので、戻り値では判定しない）
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { bundleKey, isPlainRead } from "../../src/pure/raceBundle.js";
import { internalApiHeaders } from "./internalApiHeaders.js";

const READ_RPCS = new Set([
  "get_course_win_rate_baseline",
  "get_motor_power_sums",
  "get_race_exhibition_trend",
  "get_race_return_rate",
  "get_race_st_predictability",
  "get_race_technique_profile",
  "get_racer_accident_records",
  "get_racer_front_taking_counts",
  "get_racer_popularity_record",
  "get_racer_scoped_race_rows",
]);
const MAX_CONCURRENT = 12; // 目安、根拠なし。1本目の同じ段の読み（約10本）が待たない数

// 全選手の一覧は束ごとに読むには大きく、日中に変わらないので、実体の中で使い回す
const ALL_RACERS = /\/rest\/v1\/racer_profiles\?select=racer_id(%2C|,)name(%2C|,)/;
const LASTING_MS = 10 * 60_000; // 目安、根拠なし
const lasting = new Map();

const requests = new AsyncLocalStorage();

/** 束の要求の中なら、その控え。core.js の setRequestScope に渡す */
export const currentRequest = () => requests.getStore() ?? null;

function createLimiter(max) {
  let running = 0;
  const waiting = [];
  const next = () => {
    running -= 1;
    waiting.shift()?.();
  };
  return async (work) => {
    if (running >= max) await new Promise((resolve) => waiting.push(resolve));
    running += 1;
    try {
      return await work();
    } finally {
      next();
    }
  };
}

function readKind(path, method) {
  const match = path.match(/^\/rest\/v1\/(rpc\/)?([a-z0-9_]+)/);
  if (!match) return false;
  if (match[1]) return method === "POST" && READ_RPCS.has(match[2]);
  return method === "GET";
}

function refuse(store, method, url) {
  store.refused.push(`${method} ${url.slice(0, 200)}`);
  throw new Error(`束では読まない要求: ${method} ${url.split("?")[0]}`);
}

/** URL の解き方でパスが変わる物（`..` 等）は前方一致の確かめをすり抜けるので、読まない */
function isNormalized(url, base) {
  const path = url.replace(/^https?:\/\/[^/?#]+/, "").split(/[?#]/)[0];
  return new URL(url, base).pathname === path;
}

/** 相対 URL の予想は自サイトへの内部の呼び出しにする。合言葉つきなので転送は追わない */
async function readPredictions(store, url) {
  const headers = internalApiHeaders("race-bundle");
  const response = await store.realFetch(`${store.origin}${url}`, { headers, signal: store.signal, redirect: "error" });
  if (response.ok) {
    const body = await response.clone().json().catch(() => null);
    if (Array.isArray(body?.races) && body.races.length === 0) store.emptyDay = true;
  }
  return response;
}

/** 相乗りの読みは切らず、待つのだけをこの要求の残り時間でやめる */
function orAbort(promise, signal) {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
  });
}

/** 束に入る読みは鍵で控える。入らない読み（single()・件数）の失敗は、束を控えない印にする（406 は0行） */
function record(store, plain, key, status, text) {
  if (plain) store.reads.set(key, { status, text });
  else if (status >= 400 && status !== 406) store.failed = true;
}

async function read(store, input, init) {
  const url = String(input);
  const method = String(init.method ?? "GET").toUpperCase();
  if (!isNormalized(url, store.origin)) refuse(store, method, url);
  if (url.startsWith("/api/predictions/")) return readPredictions(store, url);
  if (!url.startsWith(`${store.supabaseOrigin}/`) || !readKind(url.slice(store.supabaseOrigin.length), method)) {
    refuse(store, method, url);
  }
  const headers = new Headers(init.headers);
  const plain = isPlainRead(headers.get("accept"), headers.get("prefer"));
  const key = bundleKey(method, url, init.body);
  const lastingRead = ALL_RACERS.test(url);
  const send = () => store.limit(async () => {
    // 束をまたいで使い回す読みは、最初の要求の打ち切りを持たせない（その要求が切れると相乗りした束まで欠ける）
    const signal = lastingRead ? AbortSignal.timeout(store.deadlineMs) : store.signal;
    const response = await store.realFetch(url, { ...init, signal });
    const text = await response.text();
    return { status: response.status, headers: response.headers, text };
  });
  let reply;
  try {
    reply = await orAbort(plain ? shared(lastingRead ? lasting : store.pending, key, send) : send(), store.signal);
  } catch (error) {
    // 時間切れは 504、届かないは 502。相乗りして待った束にも、それぞれ数える
    const timedOut = store.signal.aborted || error.name === "TimeoutError";
    record(store, plain, key, timedOut ? 504 : 502, "");
    throw error;
  }
  const { status, headers: replyHeaders, text } = reply;
  record(store, plain, key, status, text);
  return new Response(status === 204 ? null : text, { status, headers: replyHeaders });
}

/** 同じ読みは1回だけ出す（束の中。一覧は束をまたぐ）。失敗は控えない（ライブラリの再試行を止めない） */
function shared(kept, key, send) {
  const held = kept.get(key);
  if (held && !(kept === lasting && Date.now() >= held.until)) return held.promise;
  const entry = { promise: send(), until: Date.now() + LASTING_MS };
  kept.set(key, entry);
  const forget = () => kept.get(key) === entry && kept.delete(key);
  entry.promise.then((reply) => reply.status >= 400 && forget(), forget);
  return entry.promise;
}

let installed = null;
function install() {
  if (installed) return installed;
  const realFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (input, init = {}) => {
    const store = requests.getStore();
    return store ? read(store, input, init) : realFetch(input, init);
  };
  installed = realFetch;
  return installed;
}

/**
 * work を束の要求の中で回し、出た読み（鍵 → {status, text}）と拒んだ要求を返す。work の失敗は error に入れる
 * @param {{ origin: string, supabaseOrigin: string, deadlineMs: number }} options
 */
export async function runBundleRequest({ origin, supabaseOrigin, deadlineMs }, work) {
  const store = {
    origin,
    supabaseOrigin,
    deadlineMs,
    emptyDay: false,
    failed: false,
    realFetch: install(),
    signal: AbortSignal.timeout(deadlineMs),
    limit: createLimiter(MAX_CONCURRENT),
    reads: new Map(),
    pending: new Map(),
    refused: [],
    memory: new Map(),
    inflight: new Map(),
  };
  const error = await requests.run(store, async () => {
    try {
      await work();
      return null;
    } catch (failure) {
      return failure;
    }
  });
  // 予想が 200 で0件の日は、直の RPC を拒んで「取得の失敗」に化ける。レースが無い、に直す
  if (store.emptyDay && error?.code === "PREDICTIONS_FAILED") error.code = "RACE_NOT_FOUND";
  return { reads: store.reads, refused: store.refused, timedOut: store.signal.aborted, failed: store.failed, error };
}
