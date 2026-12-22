/**
 * 生の HTML の head の差し込み（middleware の枝。設計は docs/adr の「生の HTML にページごとの head」）。
 *
 * 対象のパスなら、同じ host の /index.html（その配備の外枠）と head（材料の要らない種類は純関数、会場・レース詳細は
 * /api/page-head/v1/* の JSON）を並べて取り、src/pure/pageHead.js の injectPageHead で
 * title・description・canonical・JSON-LD を入れた HTML を返す。どんな失敗でも undefined を返して素通りにする
 * （今の静的な index.html がそのまま出る）。全ての UA に同じ物を返す（UA を見ない）。
 *
 * 入切は環境変数 PAGE_HEAD_KINDS（差し込む種類をカンマ区切り。未設定・空は差し込まない）。kind ごとに出し・戻しができる。
 *
 * 1要求1行の JSON のログ（上限の時間を本番の分布で決め直すため）:
 *   {page_head, outcome, ms, head_ms, shell_ms, cache, ua, country, deploy, limit}
 *   時間切れの後に裏の材料の取得が終わったら、もう1行 {outcome: "bg_done", ms, cache, ...}（打ち切られなかった本当の時間）
 *   ua は数えるためだけの粗い分類で、差し込むか・何を返すかには使わない（ADR-0114 決定2「UA で head を変えない」）
 */
import { geolocation, waitUntil } from "@vercel/functions";
import { STADIUM_NAMES } from "../../src/constants/index.js";
import { AI_PREDICTION_DESCRIPTION, AI_PREDICTION_TITLE } from "../../src/pure/aiPredictionPage.js";
import {
  PAGE_HEAD_VERSION,
  aiPredictionPageHead,
  dateListPageHead,
  injectPageHead,
  pageHeadApiRoute,
  pageHeadListRoute,
  pageHeadRoute,
  pastVenuePageHead,
  racesIndexPageHead,
} from "../../src/pure/pageHead.js";
import { internalApiHeaders } from "./internalApiHeaders.js";

/**
 * 外枠と head の材料の取得の上限（目安 1000ms）。本番（2026-11-27 19:06 の配備の後）で、日本（kix1）からの CDN の MISS は
 * 146〜286ms で差し込めたが、アメリカ（cle1・iad1、過去のレースを取るクローラーと見られる）からは MISS が全て 300ms で
 * 時間切れの素通りになった（地域ごとの CDN は id ごとに空で温まらない）。最初の 300ms はそれを見るための仮の値だった
 */
export const PAGE_HEAD_TIMEOUT_MS = 1000;

// 画面のパンくずの「ホーム」（ja の analysisPage.breadcrumbHome と同じ字。訳を変えたらここも変える）。
// middleware に ja の common.json（約280KB）を束ねないため字で持つ
const HOME_NAME = "ホーム";

// vercel.json が人の HTML のパスに付けるのと同じ字（返す応答に自分で付ける）
const RESPONSE_HEADERS = Object.freeze({
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-cache, no-store, must-revalidate, s-maxage=0",
  "cdn-cache-control": "no-store",
  "vercel-cdn-cache-control": "no-store",
  "x-content-type-options": "nosniff",
});

/**
 * 数えるためだけの粗い UA の分類（googlebot・other_bot・other）。差し込むか・何を返すかには使わない
 * @param {string|null|undefined} ua
 */
export function uaClassOf(ua) {
  const s = String(ua ?? "");
  if (/Googlebot|Google-InspectionTool/i.test(s)) return "googlebot";
  if (/bot|crawl|spider|slurp/i.test(s)) return "other_bot";
  return "other";
}

// どのログの行にも付ける項目（UA の粗い分類・国・配備・使った上限）
function logContextOf(request, env, timeoutMs) {
  return {
    ua: uaClassOf(request.headers.get("user-agent")),
    country: geolocation(request).country ?? null,
    deploy: String(env.VERCEL_DEPLOYMENT_ID ?? "").slice(0, 16) || null,
    limit: timeoutMs,
  };
}

/** PAGE_HEAD_KINDS の値から、差し込む種類の集合 */
export function enabledKinds(value) {
  return new Set(
    String(value ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

// 材料の要る種類の head（/api/page-head の JSON）。CDN を温めるため、上限の時間で止めない（時間切れの後は waitUntil で最後まで取る）。
// 版・種類が違う JSON（配備・Instant Rollback をまたいで CDN に残った物）は使わない
async function fetchApiHead(origin, route, fetchImpl, env) {
  const res = await fetchImpl(`${origin}${route.apiPath}`, {
    headers: { accept: "application/json", ...internalApiHeaders("page-head", env) },
  });
  const cache = res.headers.get("x-vercel-cache");
  if (!res.ok) return { head: null, outcome: "head_status", extra: { status: res.status, cache } };
  const json = await res.json();
  if (json?.v !== PAGE_HEAD_VERSION || json?.kind !== route.kind) {
    return { head: null, outcome: "head_version", extra: { cache } };
  }
  return { head: json, extra: { cache } };
}

function withTimeout(promise, ms) {
  let timer;
  const limit = new Promise((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`${ms}ms を越えた`);
      error.name = "TimeoutError";
      reject(error);
    }, ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

// 種類ごとの head（材料の要らない物）
function headOf(route) {
  if (route.kind === "aiPrediction") {
    return aiPredictionPageHead({
      title: AI_PREDICTION_TITLE,
      description: AI_PREDICTION_DESCRIPTION,
      homeName: HOME_NAME,
    });
  }
  if (route.kind === "racesIndex") return racesIndexPageHead({ homeName: HOME_NAME });
  if (route.kind === "dateList") return dateListPageHead({ date: route.date, homeName: HOME_NAME });
  if (route.kind === "pastVenue") {
    const venueName = STADIUM_NAMES[route.venueCode];
    if (!venueName) return null;
    return pastVenuePageHead({ ...route, venueName, homeName: HOME_NAME });
  }
  return null;
}

async function fetchShell(origin, fetchImpl, timeoutMs) {
  const res = await fetchImpl(`${origin}/index.html`, {
    headers: { accept: "text/html" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) return { html: null, status: res.status };
  return { html: await res.text(), status: res.status };
}

// 差し込む対象か。GET で、パスが対象の形で、その種類が PAGE_HEAD_KINDS にあるときだけ
function targetOf(request, env) {
  if (request.method !== "GET") return null;
  const url = new URL(request.url);
  const pure = pageHeadRoute(url.pathname) ?? pageHeadListRoute(url.pathname);
  const api = pure ? null : pageHeadApiRoute(url.pathname);
  const route = pure ?? api;
  if (!route || !enabledKinds(env.PAGE_HEAD_KINDS).has(route.kind)) return null;
  return { origin: url.origin, route, pure, api };
}

// 任意の取得（本文の断片など）。head と外枠の取得を遅らせず、時間切れ・失敗・取れなかったは null にして投げない
// （本文が遅いために、今出ている head まで落ちない。審査 2026-12-22 P1-1）。待つのは開始から deadlineMs までで、それを越えて head と外枠を待たせない
async function optionalOf(promise, { deadlineMs, now, t0 }) {
  const settled = promise.then(
    (value) => ({ value: value ?? null, outcome: value == null ? "body_none" : "body_ok" }),
    () => ({ value: null, outcome: "body_error" }),
  );
  const remaining = Math.max(0, deadlineMs - (now() - t0));
  let timer;
  const limit = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ value: null, outcome: "body_timeout" }), remaining);
  });
  const result = await Promise.race([settled, limit]).finally(() => clearTimeout(timer));
  return { ...result, ms: now() - t0 };
}

// 任意の取得を始める。同期に投げても Promise にそろえる（optionalOf が失敗を null にする）
function startOptional(fetchFn, args) {
  try {
    return Promise.resolve(fetchFn(args));
  } catch (error) {
    return Promise.reject(error);
  }
}

// head と外枠を並べて取る。上限の時間を越えたら投げ、材料の取得は waitUntil に渡して最後まで走らせ、
// 終わった時にもう1行（bg_done）出す。どちらの結果にも、取得にかかった ms を付ける。
// bodyFetch（任意。既定は無し＝今と同じ）があれば、本文の断片を3つ目として取る。本文は任意で、head と外枠の成否に影響しない
async function fetchBoth({ origin, pure, api, route }, { fetchImpl, timeoutMs, env, keepAlive, now, logBg, bodyFetch, bodyTimeoutMs }) {
  const t0 = now();
  const timed = (promise) => promise.then((value) => ({ ...value, ms: now() - t0 }));
  const headP = timed(
    pure
      ? Promise.resolve({ head: headOf(pure), outcome: "no_head", extra: {} })
      : fetchApiHead(origin, api, fetchImpl, env),
  );
  // 外枠は必ず /index.html を取る（/ は matcher に入り middleware がもう一度動く。/index.html は matcher の外）
  const shellP = timed(fetchShell(origin, fetchImpl, timeoutMs));
  // 片方が先に落ちても、もう片方の失敗を「捕まえていない」にしない
  headP.catch(() => undefined);
  shellP.catch(() => undefined);
  // 本文は head・外枠と同時に始め、任意として扱う（落ちても・遅くても head と外枠は影響を受けない）
  const bodyStarted = bodyFetch ? startOptional(bodyFetch, { origin, route }) : null;
  bodyStarted?.catch(() => undefined); // head・外枠が先に落ちて本文を待たないときも、失敗を「捕まえていない」にしない
  try {
    const [head, shell] = await withTimeout(Promise.all([headP, shellP]), timeoutMs);
    const body = bodyStarted ? await optionalOf(bodyStarted, { deadlineMs: bodyTimeoutMs ?? timeoutMs, now, t0 }) : null;
    return [head, shell, body];
  } catch (error) {
    if (api) {
      keepAlive(
        headP.then(
          (h) => logBg(h.head ? "bg_done" : h.outcome, { ms: h.ms, ...h.extra }),
          (e) => logBg("bg_error", { message: String(e?.message ?? e).slice(0, 200) }),
        ),
      );
    }
    throw error;
  }
}

/**
 * @param {Request} request
 * @param {{env?: Record<string, string|undefined>, fetchImpl?: typeof fetch, timeoutMs?: number,
 *   log?: (line: string) => void, now?: () => number, waitUntil?: (p: Promise<unknown>) => void,
 *   bodyFetch?: (target: {origin: string, route: object}) => Promise<string|null>, bodyTimeoutMs?: number}} [deps]
 *   bodyFetch は本文の断片の任意の取得（既定は無し＝今と同じ。まだ誰も渡さない。head と外枠の成否に影響せず、時間切れ・失敗は null）
 *   既定は process.env・fetch・console.log・@vercel/functions の waitUntil（試験で差し替える）
 * @returns {Promise<Response|undefined>} 差し込んだ HTML。素通りは undefined
 */
export async function respondWithPageHead(request, deps = {}) {
  const { env, fetchImpl, timeoutMs, log, now, waitUntil: keepAlive, bodyFetch, bodyTimeoutMs } = {
    env: process.env,
    fetchImpl: (...args) => fetch(...args),
    timeoutMs: PAGE_HEAD_TIMEOUT_MS,
    log: console.log,
    now: Date.now,
    waitUntil,
    ...definedOf(deps),
  };
  const started = now();
  let kind = null;
  let context = {};
  const write = (fields) => log(JSON.stringify({ page_head: kind, ...fields, ...context }));
  const done = (outcome, extra = {}) => {
    write({ outcome, ms: now() - started, ...extra });
    return undefined;
  };
  const logBg = (outcome, extra) => write({ outcome, ...extra });
  // middleware の例外は対象の全ページの 5xx になるので、この枝の失敗は種類を問わず素通りにする
  // （AGENTS.md の「try/catch は種類で分けるときだけ」の例外）
  try {
    const target = targetOf(request, env);
    if (!target) return undefined;
    kind = target.route.kind;
    context = logContextOf(request, env, timeoutMs);
    const [head, shell, body] = await fetchBoth(target, { fetchImpl, timeoutMs, env, keepAlive, now, logBg, bodyFetch, bodyTimeoutMs });
    const timing = { head_ms: head.ms, shell_ms: shell.ms, ...head.extra, ...(body ? { body: body.outcome, body_ms: body.ms } : {}) };
    if (!head.head) return done(head.outcome, timing);
    if (shell.html === null) return done("shell_status", { status: shell.status, ...timing });
    const html = injectPageHead(shell.html, head.head);
    if (html === null) return done("not_injectable", timing);
    const ms = now() - started;
    done("injected", timing);
    return new Response(html, {
      status: 200,
      headers: { ...RESPONSE_HEADERS, "server-timing": `page-head;dur=${ms}` },
    });
  } catch (error) {
    return done(...failureOf(error));
  }
}

// undefined の値を落とす（呼び手が渡した undefined で既定を消さない）
const definedOf = (obj) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

// 例外の理由（時間切れか、それ以外か）と短い文
function failureOf(error) {
  const outcome = error?.name === "TimeoutError" ? "timeout" : "error";
  return [outcome, { message: String(error?.message ?? error).slice(0, 200) }];
}
