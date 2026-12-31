/**
 * 画面の読み取りを中継（/api/sb、ADR-0116）へ振り分ける fetch（段2、設計 docs/design/data-cdn-cache/design.md §4.2）。
 *
 * supabase-js の global.fetch に渡す（src/services/supabaseClient.js）。許可の表の GET・HEAD だけを中継の URL に
 * 書き換え、それ以外（書き込み・auth・許可の外の表・RPC）は元の fetch のまま Supabase へ直に出す。Queries は変えない。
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
  "outer_alert_live",
]);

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
 * @param {{ method?: string, headers?: unknown, signal?: unknown }} [init]
 * @param {string} relayBase 例 "https://www.boat-ai.jp/api/sb"
 * @returns {{ url: string, init: { method: string, signal?: unknown } } | null}
 */
export function toRelayRequest(input, init = {}, relayBase) {
  if (typeof input !== "string") return null;
  const method = String(init.method ?? "GET").toUpperCase();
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

/** Supabase が 5xx を返した失敗の印（値は上流の status。中継の時間切れは 504）。中継と /api/predictions が付ける */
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
