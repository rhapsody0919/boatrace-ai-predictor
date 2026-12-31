/**
 * 画面の読み取りの中継（/api/sb/rest/v1/<表>・/api/sb/rest/v1/rpc/<関数>、ADR-0116、設計 docs/design/data-cdn-cache/design.md §4.1）。
 *
 * 許可の一覧の表・関数の GET だけを匿名キーで Supabase の PostgREST へ中継し、表の区分の s-maxage を付けて CDN に置かせる。
 * - CDN のキーは URL だけ。応答の形を変える Accept・Prefer・HEAD は、画面の fetch がクエリの印（__a・__p・__h）へ移し、
 *   ここで header に戻して印を消す（Vary に頼らない）
 * - 自分で拒んだ応答には x-sb-relay-reject を付ける（画面は直で1回取り直す、ADR-0116 決定4）。PostgREST 自身の 4xx には付けない
 * - 失敗をデータなしにしない（ADR-0069）: Supabase の 5xx・届かないは 502、どれも no-store
 * - Supabase の 5xx と時間切れに x-sb-relay-upstream を付ける（画面は直で取り直さない、ADR-0116 決定4）。本文は error code だけ残す
 * - サービスキーは使わない。権限は今の画面（匿名キー）と同じ
 */

import { UPSTREAM_FAILURE_HEADER } from "../../src/pure/relayFetch.js";

/** 表の区分ごとの CDN の秒数（設計 §2.3。cache-strategy.md のパターン C） */
export const TIERS = {
  live: { sMaxAge: 30, swr: 30 },
  today: { sMaxAge: 120, swr: 60 },
  daily: { sMaxAge: 600, swr: 600 },
  static: { sMaxAge: 3600, swr: 86400 },
};

/** 中継してよい表と区分。段1は日次・不変の表だけ（段2で画面を切り替える物と同じ） */
export const RELAY_TABLES = {
  venue_motor_stats: "daily",
  motor_pretest_stats: "daily",
  // 期別成績は期の取り込み（fan、年2回。scripts/lib/fanPeriodJob.js）でしか変わらない。URL が選手の組ごとに分かれ日次の 600s では当たらないので不変に置く
  racer_period_stats: "static",
  race_series: "daily",
  winning_technique_stats: "daily",
  losing_technique_stats: "daily",
  top_start_stats: "daily",
  exhibition_time_top_stats: "daily",
  venues: "static",
  venue_motor_start_dates: "static",
  // 展示後の行は締切前に増える
  outer_alert_live: "live",
};

/** 中継してよい RPC（STABLE だけ）。段1は無し */
export const RELAY_RPCS = {};

// 上流の応答と本文を読み切るまで。匿名の statement_timeout 3秒の失敗は先に受け取り、Edge の応答開始の上限25秒より前に切る（10秒は目安）
export const UPSTREAM_TIMEOUT_MS = 10_000;

const PAST_YESTERDAY = { sMaxAge: 3600, swr: 3600 };
// 2日以上前も1日にしない（kfile-sync・result-catchup・取り込みの直しが後から書く。設計 §2.3、目安・根拠なし）
const PAST_OLDER = { sMaxAge: 21600, swr: 3600 };
const EMPTY = { sMaxAge: 15, swr: 15 };

// 画面の fetch が header を移す印と、その許可の値
const ACCEPT_MARK = { o: "application/vnd.pgrst.object+json" };
const PREFER_MARK = { exact: "count=exact", planned: "count=planned", estimated: "count=estimated" };
const RESERVED_KEYS = new Set(["select", "order", "limit", "offset", "or", "and"]);
const COLUMN_KEY = /^[a-z_][a-z0-9_]*$/;
const RACE_ID = /\d{4}-\d{2}-\d{2}-\d{2}-\d{2}/g;

/** JST の日付（YYYY-MM-DD）。UTC で比べない（api/_lib/predictionsCache.js と同じ理由） */
export function jstDate(nowMs) {
  return new Date(nowMs + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function reject(status, reason) {
  return { reject: { status, reason } };
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return null; // 壊れた % の表記。呼び手が 400 にする
  }
}

/** select の埋め込み（`venues(name)`・`v:venues!fk(name)`）が許可の表の間だけか */
function embedsAllowed(select) {
  const embedded = [...select.matchAll(/([a-z_][a-z0-9_]*)(?:![a-z0-9_]+)?\(/g)];
  return embedded.every((m) => Object.hasOwn(RELAY_TABLES, m[1]));
}

/** 印の1組を読む。印でなければ null、印なら状態を変えて true、許可の外なら拒む理由 */
function readMark(state, key, value) {
  const marks = { __a: ["accept", ACCEPT_MARK], __p: ["prefer", PREFER_MARK] };
  if (Object.hasOwn(marks, key)) {
    const [field, table] = marks[key];
    if (!Object.hasOwn(table, value)) return field;
    state[field] = table[value];
    return true;
  }
  if (key !== "__h") return null;
  if (value !== "1") return "head";
  state.head = true;
  return true;
}

/** 転送する1組の検査。拒む理由か null */
function pairError(key, decoded) {
  if (!RESERVED_KEYS.has(key) && !COLUMN_KEY.test(key)) return "param";
  if (key === "select" && !embedsAllowed(decoded)) return "embed";
  return null;
}

/** クエリを1組ずつ読み、印を header の値へ、残りを転送の組へ分ける */
function parseQuery(raw, name, segmentKey) {
  const state = { accept: "application/json", prefer: null, head: false };
  const forward = [];
  const raceIdValues = [];
  for (const pair of raw === "" ? [] : raw.split("&")) {
    const eq = pair.indexOf("=");
    const key = pair.slice(0, eq);
    const value = pair.slice(eq + 1);
    const decoded = eq > 0 ? safeDecode(value) : null;
    if (decoded === null) return { error: "malformed_query" };
    if (key === segmentKey && decoded === name) continue;
    const mark = readMark(state, key, value);
    if (typeof mark === "string") return { error: mark };
    if (mark === true) continue;
    const error = pairError(key, decoded);
    if (error) return { error };
    if (key === "race_id") raceIdValues.push(decoded);
    forward.push(pair);
  }
  return { state, forward, raceIdValues };
}

/**
 * 要求を判定する（純粋。fetch しない）。
 * @param {{ method: string, url: URL, kind: "table"|"rpc", name: string, segmentKey: string }} input
 *   segmentKey は Vercel が動的パスの値をクエリに足すときのキー（転送しない）
 */
export function decideRelay({ method, url, kind, name, segmentKey }) {
  if (method !== "GET" && method !== "HEAD") return reject(405, "method");
  const allowed = kind === "rpc" ? RELAY_RPCS : RELAY_TABLES;
  if (!Object.hasOwn(allowed, name)) return reject(404, "not_allowed");

  const parsed = parseQuery(url.search.slice(1), name, segmentKey);
  if (parsed.error) return reject(400, parsed.error);
  const { state, forward, raceIdValues } = parsed;
  return {
    upstreamPath: kind === "rpc" ? `rpc/${name}` : name,
    upstreamQuery: forward.join("&"),
    upstreamMethod: state.head || method === "HEAD" ? "HEAD" : "GET",
    accept: state.accept,
    prefer: state.prefer,
    tier: allowed[name],
    raceIdValues,
  };
}

/** 成功の応答の Cache-Control。race_id が全部今日（JST）より前なら過去、0件は短く */
export function relayCacheControl({ tier, raceIdValues }, bodyText, nowMs) {
  const today = jstDate(nowMs);
  const yesterday = jstDate(nowMs - 24 * 3600 * 1000);
  const dates = raceIdValues.flatMap((v) => (v.match(RACE_ID) ?? []).map((id) => id.slice(0, 10)));
  let ttl = TIERS[tier];
  if (dates.length > 0 && dates.every((d) => d < today)) {
    ttl = dates.every((d) => d < yesterday) ? PAST_OLDER : PAST_YESTERDAY;
  }
  const trimmed = bodyText.trim();
  if (trimmed === "[]" || trimmed === "null") ttl = EMPTY;
  return `public, max-age=0, s-maxage=${ttl.sMaxAge}, stale-while-revalidate=${ttl.swr}, stale-if-error=3600`;
}

function noStore(status, error, extra = {}, body = {}) {
  return new Response(JSON.stringify({ success: false, error, ...body }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra },
  });
}

// SQLSTATE（57014 等）か PostgREST の code だけ。message・details・hint は SQL や内部の名前を含みうるので返さない
const ERROR_CODE = /^([0-9A-Z]{5}|PGRST[0-9]+)$/;

/** Supabase の 5xx を印つきの 502 にする */
async function upstreamFailure(upstream) {
  let code;
  try {
    code = JSON.parse(await upstream.text())?.code;
  } catch {
    // 理由: 本文が JSON でない（ゲートウェイの HTML 等）・読めないときは code が無いだけで、失敗の返し方は変えない
  }
  const message = `upstream ${upstream.status}`;
  const body = typeof code === "string" && ERROR_CODE.test(code) ? { message, code } : { message };
  return noStore(502, message, { [UPSTREAM_FAILURE_HEADER]: String(upstream.status) }, body);
}

/** 時間切れも Supabase の失敗と同じ印を付ける（詰まった DB へ画面が直で読み直さない） */
function upstreamTimeout() {
  const message = "upstream timeout";
  console.error(`[sb-relay] ${message}`);
  return noStore(504, message, { [UPSTREAM_FAILURE_HEADER]: "504" }, { message });
}

/** Supabase へ送る header（匿名キーは関数の物。画面の鍵の header は使わない） */
function upstreamHeaders(decision, key) {
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    Accept: decision.accept,
    "x-client-info": "boatai-sb-relay",
  };
  if (decision.prefer) headers.Prefer = decision.prefer;
  return headers;
}

/** 返す header は許可の一覧だけ（Edge の fetch が gzip を解くので content-encoding・content-length を返さない。set-cookie も返さない） */
function relayResponse(req, upstream, decision, bodyText) {
  const out = {
    "Content-Type": upstream.headers.get("content-type") ?? "application/json",
    "X-Robots-Tag": "noindex",
    "Cache-Control": upstream.ok ? relayCacheControl(decision, bodyText, Date.now()) : "no-store",
  };
  const contentRange = upstream.headers.get("content-range");
  if (contentRange) out["Content-Range"] = contentRange;
  return new Response(req.method === "HEAD" ? null : bodyText, { status: upstream.status, headers: out });
}

/**
 * Edge 関数の本体を作る。
 * @param {"table"|"rpc"} kind
 * @param {string} segmentKey 動的パスのファイル名の [] の中
 * @param {{ timeoutMs?: number }} [options] timeoutMs は試験だけが短くする
 */
export function createRelayHandler(kind, segmentKey, { timeoutMs = UPSTREAM_TIMEOUT_MS } = {}) {
  return async function handler(req) {
    const url = new URL(req.url);
    const name = safeDecode(url.pathname.split("/").pop() ?? "") ?? "";
    const decision = decideRelay({ method: req.method, url, kind, name, segmentKey });
    if (decision.reject) {
      const { status, reason } = decision.reject;
      return noStore(status, reason, { "x-sb-relay-reject": reason });
    }

    const base = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
    const key = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
    if (!base || !key) return noStore(502, "relay not configured");

    const query = decision.upstreamQuery ? `?${decision.upstreamQuery}` : "";
    // signal は本文の読み取りも切る。finally で止めるので、読み終えるまで動く
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeoutMs);
    try {
      let upstream;
      try {
        upstream = await fetch(`${base}/rest/v1/${decision.upstreamPath}${query}`, {
          method: decision.upstreamMethod,
          headers: upstreamHeaders(decision, key),
          signal: abort.signal,
        });
      } catch (error) {
        if (abort.signal.aborted) return upstreamTimeout();
        console.error("[sb-relay] upstream unreachable:", error);
        return noStore(502, "upstream unreachable"); // fetch の例外の文は接続先を含みうるので返さない
      }
      if (upstream.status >= 500) return await upstreamFailure(upstream);
      const bodyText = decision.upstreamMethod === "HEAD" ? "" : await upstream.text();
      return relayResponse(req, upstream, decision, bodyText);
    } catch (error) {
      if (abort.signal.aborted) return upstreamTimeout();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  };
}
