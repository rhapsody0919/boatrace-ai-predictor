/**
 * 生の HTML の head の材料の関数（/api/page-head/v1/*。設計は docs/adr の「生の HTML にページごとの head」）。
 *
 * middleware が head を差し込むために取る JSON。中身は人の画面・ボット向け HTML（ADR 0089）と同じ関数の値で、
 * 会場ページ（本日分）は botPage.js の venueModelOf、レース詳細（本日・過去日）は botRace.js の raceHeadParts を使い、
 * JSON-LD はどちらも botPageRender.js の pageHeadOf で組む。
 * - 正常: 200 の JSON {v, kind, title, description, canonical, jsonLd}。CDN にキャッシュする（kind ごとの s-maxage）
 * - 材料が取れない・形が違う: 503・no-store・Retry-After（「該当なし」や古い値を CDN に残さない。middleware は素通り）
 * - パスの形の外: 404・no-store。GET・HEAD の外: 405。クエリ文字列は見ない
 * - 会場の head は節の行（race_series）を読まない。title・description・パンくずは本日のレースだけから組み、
 *   節の行は開催の帯（head の外）にしか効かない。読むと /api/races/today の後に Supabase の取得が直列に足され、
 *   CDN の MISS で 1000ms の上限を越えていた（2026-11-28 の本番のログ）
 * - 会場の head は関数の中の時間を1行の JSON でログに出す（{page_head_fn, venue, status, ms, today_ms, up_ms}、
 *   取り直したときは {page_head_fn: "today_load", ms, status, cache} も）。節の行を外した後も会場の MISS が
 *   1000ms を越えた（2026-11-29 の本番、裏の本当の時間 1074〜1451ms）ので、/api/races/today の取り直し・
 *   その CDN の MISS・関数の冷えた起動のどれが遅いかを分ける。数えるためだけで、返す物には使わない
 * - 会場の head の材料は、/api/races/today（edge）が呼ぶのと同じ RPC get_today_races を、この関数（syd1、DB と同じ地域）から
 *   anon キーで直に呼ぶ。origin の CDN を経由すると、その地域・その会場で初めての要求が races/today の CDN の MISS も待ち
 *   1000ms を越えていた（2026-11-30 の本番のログ。MISS 244〜740ms）。RETURNS JSON の1値なので 1000行の上限に当たらない
 */
import { readFileSync } from "node:fs";
import { getJSTNow } from "../../src/pure/jstDate.js";
import { PAGE_HEAD_VERSION } from "../../src/pure/pageHead.js";
import {
  createTodayRacesSource,
  originOf,
  tFromResources,
  venueModelOf,
} from "./botPage.js";
import { pageHeadOf } from "./botPageRender.js";
import { createPredictionsSource, jstToday, parseBotRaceUrl, raceHeadParts } from "./botRace.js";

// JSON の形の版は middleware と同じ定数（src/pure/pageHead.js）
export { PAGE_HEAD_VERSION };

export const VENUE_HEAD_HEADERS = Object.freeze({
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control":
    "public, max-age=0, s-maxage=300, stale-while-revalidate=60, stale-if-error=3600",
});
// レース詳細は本日（結果・中止で title が変わる）を材料の /api/predictions と同じ 300 秒、過去日（変わらない）を長く残す。
// 本日を材料より短くしても、材料が CDN に 300 秒残るので新しくならず、MISS が増えるだけ（2026-11-28 の本番のログ）
const raceHeadHeaders = (isToday) =>
  Object.freeze({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": isToday
      ? "public, max-age=0, s-maxage=300, stale-while-revalidate=60, stale-if-error=3600"
      : "public, max-age=0, s-maxage=86400, stale-while-revalidate=3600, stale-if-error=3600",
  });
const NO_STORE = Object.freeze({
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "no-store",
});
const UNAVAILABLE = Object.freeze({ ...NO_STORE, "Retry-After": "300" });

const VENUE_PATH = /^\/api\/page-head\/v1\/venue\/([1-9]|1\d|2[0-4])$/;
const RACE_PATH = /^\/api\/page-head\/v1\/race\/([^/]+)$/;

// ja の訳。静的なパスで読む（関数の束に入る。botPage.js の getLocaleT は言語をパスに入れて読むので
// vercel.json の includeFiles が要り、この関数には付いていない）
let jaTPromise = null;
function getBundledJaT() {
  jaTPromise ??= tFromResources("ja", {
    ja: {
      common: JSON.parse(
        readFileSync(new URL("../../src/locales/ja/common.json", import.meta.url), "utf8"),
      ),
    },
  }).catch((e) => {
    jaTPromise = null;
    throw e;
  });
  return jaTPromise;
}

const plain = (status, headers, body) => ({ status, headers, body });

const pathnameOf = (url) => {
  try {
    return new URL(url ?? "", "http://localhost").pathname;
  } catch {
    return null; // 読めない URL は形の外（404）
  }
};
const methodNotAllowed = () => plain(405, { ...NO_STORE, Allow: "GET, HEAD" }, "405 Method Not Allowed\n");
const notFound = () => plain(404, NO_STORE, "404 Not Found\n");

// 会場の head は節の行を使わない（上の注釈）。venueModelOf に渡す「節の行なし」
const NO_SERIES_ROWS = async () => [];

// 関数の束が読まれた時刻。up_ms（この束の起動からの ms）が小さい要求は冷えた起動に当たる
const LOADED_AT = Date.now();
const logLine = (fields) => console.log(JSON.stringify(fields));

/**
 * @param {{method?: string, url?: string, headers?: Record<string, string>}} req
 * @param {{getTodayJson: (origin: string) => Promise<unknown>, getT: () => Promise<Function>, now: () => number, log?: (fields: object) => void, loadedAt?: number}} deps
 * @returns {Promise<{status: number, headers: Record<string, string>, body: string}>}
 */
export async function respondVenueHead(
  { method, url, headers },
  { getTodayJson, getT, now, log = () => {}, loadedAt = LOADED_AT },
) {
  if (method !== "GET" && method !== "HEAD") return methodNotAllowed();
  const m = VENUE_PATH.exec(pathnameOf(url) ?? "");
  if (!m) return notFound();
  const origin = originOf(headers);
  if (!origin) return plain(400, NO_STORE, "400 Bad Request\n");
  const venueCode = Number(m[1]);
  const startedAt = now();
  let todayMs = null;
  const timing = (status) => ({
    page_head_fn: "venue", venue: venueCode, status, ms: now() - startedAt, today_ms: todayMs, up_ms: startedAt - loadedAt,
  });
  try {
    const todayJson = getTodayJson(origin).finally(() => {
      todayMs = now() - startedAt;
    });
    const [json, t] = await Promise.all([todayJson, getT()]);
    const today = getJSTNow(new Date(now())).toISOString().slice(0, 10);
    const model = await venueModelOf(json, venueCode, { t, lang: "ja", today }, NO_SERIES_ROWS);
    const body = JSON.stringify({ v: PAGE_HEAD_VERSION, kind: "venue", ...pageHeadOf(model) });
    log(timing(200));
    return plain(200, VENUE_HEAD_HEADERS, body);
  } catch (e) {
    console.error(`[page-head] venue ${venueCode}: 503 ${e?.name}: ${e?.message}`);
    log(timing(503));
    return plain(503, UNAVAILABLE, "503 Service Unavailable\n");
  }
}

/**
 * レース詳細（/race/{id}、ja）の head。本日も過去日も受ける（人の画面と同じく本日か過去日かでパンくずが変わる）
 * @param {{method?: string, url?: string, headers?: Record<string, string>}} req
 * @param {{getRaces: (origin: string, date: string) => Promise<object[]>, getT: () => Promise<Function>, now: () => number}} deps
 */
export async function respondRaceHead({ method, url, headers }, { getRaces, getT, now }) {
  if (method !== "GET" && method !== "HEAD") return methodNotAllowed();
  const m = RACE_PATH.exec(pathnameOf(url) ?? "");
  const key = m ? parseBotRaceUrl(`/race/${m[1]}`, "ja") : null;
  if (!key) return notFound();
  const origin = originOf(headers);
  if (!origin) return plain(400, NO_STORE, "400 Bad Request\n");
  const isToday = key.date === jstToday(now());
  try {
    const [races, t] = await Promise.all([getRaces(origin, key.date), getT()]);
    const parts = raceHeadParts(races, key, t, isToday);
    // 材料は取れたがその id のレースが無い（人の画面は「見つからない」で noindex）。CDN に残さない
    if (!parts) return notFound();
    const body = JSON.stringify({ v: PAGE_HEAD_VERSION, kind: "race", ...pageHeadOf(parts) });
    return plain(200, raceHeadHeaders(isToday), body);
  } catch (e) {
    console.error(`[page-head] race ${key.raceId}: 503 ${e?.name}: ${e?.message}`);
    return plain(503, UNAVAILABLE, "503 Service Unavailable\n");
  }
}

/**
 * /api/races/today（api/races/today.js）と同じ RPC・同じ anon キーで本日のレースを取る（createTodayRacesSource の request）
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} [env]
 */
export const todayRacesRpcRequest = (env = process.env) => async (_origin, { fetchImpl, signal }) => {
  const base = env.VITE_SUPABASE_URL || env.SUPABASE_URL;
  const key = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY;
  if (!base || !key) throw new Error("Supabase の URL か anon キーが無い");
  return fetchImpl(`${String(base).replace(/\/$/, "")}/rest/v1/rpc/get_today_races`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", accept: "application/json" },
    body: "{}",
    signal,
  });
};

const defaultTodaySource = createTodayRacesSource({
  request: todayRacesRpcRequest(),
  onLoad: (fields) => logLine({ page_head_fn: "today_load", ...fields }),
});

const defaultRaceSource = createPredictionsSource();

// Vercel の Node 関数のハンドラ（req, res）の形にする
const toHandler = (respond, deps) =>
  async function handler(req, res) {
    const { status, headers, body } = await respond(
      { method: req.method, url: req.url, headers: req.headers },
      deps,
    );
    res.statusCode = status;
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    res.end(req.method === "HEAD" ? undefined : body);
  };

/** レース詳細の head の関数のハンドラ。deps は verify で差し替える */
export function createRaceHeadHandler({ getRaces = defaultRaceSource, getT = getBundledJaT, now = Date.now } = {}) {
  return toHandler(respondRaceHead, { getRaces, getT, now });
}

/** Vercel の Node 関数のハンドラ（req, res）。deps は verify で差し替える */
export function createVenueHeadHandler({
  getTodayJson = defaultTodaySource,
  getT = getBundledJaT,
  now = Date.now,
  log = logLine,
} = {}) {
  return toHandler(respondVenueHead, { getTodayJson, getT, now, log });
}
