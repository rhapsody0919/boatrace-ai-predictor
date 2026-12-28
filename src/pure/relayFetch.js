/**
 * 画面の読み取りを中継（/api/sb、ADR-0116）へ振り分ける fetch（段2、設計 docs/design/data-cdn-cache/design.md §4.2）。
 *
 * supabase-js の global.fetch に渡す（src/services/supabaseClient.js）。許可の表の GET・HEAD と許可の RPC の POST だけを
 * 中継の URL（GET）に書き換え、それ以外（書き込み・auth・許可の外の表・RPC）は元の fetch のまま Supabase へ直に出す。Queries は変えない。
 * - 中継の CDN のキーは URL だけなので、応答の形を変える Accept・Prefer・HEAD をクエリの印（__a・__p・__h）へ移す。
 *   知らない Accept・Prefer の値は中継しない（直で取る）
 * - 鍵の header（apikey・Authorization）は中継へ送らない（中継の関数が匿名キーを付け直す）
 * - 中継が 5xx・403（/api の関門）・414・431・自分で拒んだ印（x-sb-relay-reject）を返すか、届かないときは、
 *   1回だけ直で取り直して onFallback で知らせる（ADR-0116 決定4）。PostgREST 自身の 4xx はそのまま返す
 * - ただし Supabase の 5xx の印（x-sb-relay-upstream）が付いた失敗は取り直さない（弱った DB に同じ読みを重ねない）
 * pure の根なので URL・Headers・fetch のグローバルを使わない（fetch は引数で受ける）。
 */

/** 中継する表。api/_lib/sbRelay.js の RELAY_TABLES と同じ（食い違いは verify-sb-relay-fetch.js が見る） */
export const RELAY_TABLES = new Set([
  "venue_motor_stats",
  "motor_pretest_stats",
  "racer_period_stats",
  "race_series",
  "winning_technique_stats",
  "losing_technique_stats",
  "top_start_stats",
  "exhibition_time_top_stats",
  "venues",
  "venue_motor_start_dates",
]);

/**
 * 中継する RPC（画面と api/_lib/sbRelay.js が同じ物を読む。1件消すと両方から外れ、画面は直の POST に戻る）。
 * 当日の値（直前情報・オッズ・結果）が返りに混じる関数は載せない。params はこの順に URL へ並べる引数と値の形。
 * asOfParam の日付が JST の今日より後の呼び出しは、当日の値が窓に入るので CDN に置かない
 */
export const RELAY_RPCS = {
  // 会場の窓は [p_race_date − 730日, p_race_date) で当日を含まない。全国は公開済みの期別成績（マイグレーション 199）
  get_course_win_rate_baseline: {
    tier: "daily",
    asOfParam: "p_race_date",
    params: { p_race_date: /^\d{4}-\d{2}-\d{2}$/, p_venue_code: /^([1-9]|1\d|2[0-4])$/ },
  },
};

/**
 * RPC の引数を決まった順のクエリにする。同じ中身の呼び出しが同じ CDN のキーになる。
 * 許可の引数がちょうど揃い、値が形に合う文字列か数のときだけ。それ以外（null・物・余り・不足）は null
 * @returns {string | null}
 */
export function relayRpcQuery(name, args) {
  if (!Object.hasOwn(RELAY_RPCS, name) || typeof args !== "object" || args === null) return null;
  const params = Object.entries(RELAY_RPCS[name].params);
  if (Object.keys(args).length !== params.length) return null;
  const pairs = params.map(([key, shape]) => {
    const value = Object.hasOwn(args, key) ? args[key] : null;
    const scalar = typeof value === "string" || typeof value === "number";
    return scalar && shape.test(String(value)) ? `${key}=${value}` : null;
  });
  return pairs.includes(null) ? null : pairs.join("&");
}

const RPC_URL = /^https?:\/\/[^/?#]+\/rest\/v1\/rpc\/([a-z_][a-z0-9_]*)$/;

/** supabase-js の rpc()（POST の JSON）を中継の GET にする。中継できなければ null */
function toRelayRpcRequest(input, init, relayBase) {
  const match = input.match(RPC_URL);
  if (!match || typeof init.body !== "string") return null;
  const profile = headerOf(init.headers, "content-profile");
  if (marksFor(init.headers, "POST")?.length !== 0 || (profile && profile !== "public")) return null;
  let args;
  try {
    args = JSON.parse(init.body);
  } catch {
    return null; // 理由: 読めない本文は中継せず、元の要求のまま Supabase に出す（失敗はそこで見える）
  }
  const query = relayRpcQuery(match[1], args);
  if (query === null) return null;
  return { url: `${relayBase}/rest/v1/rpc/${match[1]}?${query}`, init: { method: "GET", signal: init.signal } };
}

const ACCEPT_OBJECT = "application/vnd.pgrst.object+json";
const PLAIN_ACCEPT = new Set(["application/json", "*/*"]);
const PREFER_MARK = {
  "count=exact": "exact",
  "count=planned": "planned",
  "count=estimated": "estimated",
};
const RETRY_STATUS = new Set([403, 414, 431]);
const TABLE_URL = /^https?:\/\/[^/?#]+\/rest\/v1\/([a-z_][a-z0-9_]*)(?:\?([^#]*))?$/;

/** header を名前（小文字）で読む。Headers・[名, 値] の配列・物のどれでも */
function headerOf(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === "function") return headers.get(name);
  const entries = Array.isArray(headers) ? headers : Object.entries(headers);
  const hit = entries.find(([key]) => String(key).toLowerCase() === name);
  return hit ? String(hit[1]) : null;
}

/** Accept・Prefer・HEAD を印にする。中継できない値なら null */
function marksFor(headers, method) {
  const marks = [];
  const accept = headerOf(headers, "accept");
  if (accept && !PLAIN_ACCEPT.has(accept)) {
    if (accept !== ACCEPT_OBJECT) return null;
    marks.push("__a=o");
  }
  const prefer = headerOf(headers, "prefer");
  if (prefer) {
    if (!Object.hasOwn(PREFER_MARK, prefer)) return null;
    marks.push(`__p=${PREFER_MARK[prefer]}`);
  }
  if (method === "HEAD") marks.push("__h=1");
  return marks;
}

/**
 * Supabase への要求を中継の要求に書き換える。中継しない要求なら null。
 * @param {unknown} input supabase-js は URL の文字列で渡す（それ以外は中継しない）
 * @param {{ method?: string, headers?: unknown, body?: unknown, signal?: unknown }} [init]
 * @param {string} relayBase 例 "https://www.boat-ai.jp/api/sb"
 * @returns {{ url: string, init: { method: string, signal?: unknown } } | null}
 */
export function toRelayRequest(input, init = {}, relayBase) {
  if (typeof input !== "string") return null;
  const method = String(init.method ?? "GET").toUpperCase();
  if (method === "POST") return toRelayRpcRequest(input, init, relayBase);
  if (method !== "GET" && method !== "HEAD") return null;
  const match = input.match(TABLE_URL);
  if (!match || !RELAY_TABLES.has(match[1])) return null;
  const marks = marksFor(init.headers, method);
  if (marks === null) return null;
  const query = [match[2] ?? "", ...marks].filter(Boolean).join("&");
  return {
    url: `${relayBase}/rest/v1/${match[1]}${query ? `?${query}` : ""}`,
    init: { method: "GET", signal: init.signal },
  };
}

/** Supabase が 5xx を返した失敗の印（値は上流の status）。中継と /api/predictions が付ける */
export const UPSTREAM_FAILURE_HEADER = "x-sb-relay-upstream";

/** @param {{ headers: { has: (name: string) => boolean } }} response */
export function isUpstreamFailure(response) {
  return response.headers.has(UPSTREAM_FAILURE_HEADER);
}

/** 中継の応答のうち、直で取り直す物 */
export function needsDirectRetry(response) {
  if (isUpstreamFailure(response)) return false;
  return (
    response.status >= 500 ||
    RETRY_STATUS.has(response.status) ||
    response.headers.has("x-sb-relay-reject")
  );
}

/**
 * @param {(input: unknown, init?: object) => Promise<{ status: number, headers: { has: (name: string) => boolean } }>} baseFetch 元の fetch
 * @param {string} relayBase 中継の根の URL
 * @param {(reason: string) => void} onFallback 直で取り直したときに呼ぶ（回数を数える）
 */
export function createRelayFetch(baseFetch, relayBase, onFallback) {
  return async function relayFetch(input, init) {
    const relay = toRelayRequest(input, init, relayBase);
    if (!relay) return baseFetch(input, init);
    try {
      const response = await baseFetch(relay.url, relay.init);
      if (!needsDirectRetry(response)) return response;
      onFallback(`status ${response.status}`);
    } catch (error) {
      // 呼び手が止めた（AbortController）なら取り直さない
      if (init?.signal?.aborted) throw error;
      onFallback(`network ${error?.message ?? error}`);
    }
    return baseFetch(input, init);
  };
}
