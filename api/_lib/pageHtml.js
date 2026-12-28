/**
 * /api/page-html/{top|today|venue/N}（docs/design/raw-html-body/design.md §12.2、段2b。**配線しない**＝middleware も vercel.json の rewrite もまだ向けない）。
 * 外枠（HTTP で /index.html）に、今日の AI予想の本文（会場はその会場の head も）を入れた HTML を返す。
 * - **既定は止める**: env.PAGE_HTML_ENABLED が "1" でなければ、直叩きでも本文を返さず外枠だけを no-store＋noindex で返す（材料は読まない）。有効化は段5（2027-01-04 の後・オーナー）
 * - 時刻で変わる所は作った時点の時刻で決める（画面と同じ決め方）: トップは会場の「次のレース」、/today は締切前の行だけを見せる（過ぎた行も hidden で残す＝画面の DOM と同じ）
 * - 成功: 200・Cache-Control s-maxage=min(900, 次の JST 0時まで)。トップと /today は次の締切まで（下限300秒）に縮める。札（vercel-cache-tag の見出し。効くかは未確認、設計 §12.7 の2）は page-html と page-html-{種類}
 * - 失敗（材料が取れない・形が違う・JST の今日と違う・外枠に差し込めない・例外）: **200 で外枠（今の SPA）を no-store**。503 は使わない
 * - 外枠も取れない: 外枠の中身を関数に持たず、静的な /index.html へ 302（no-store）
 * - 外枠が自分の配備の物でない・分からない（src/pure/shellVersion.js）: 返さず、同じページの ?shell=static へ 302（no-store）。middleware がこの印を関数へ向けないので静的な外枠が出る
 * 全体を try/catch で包むのは、この関数の失敗を人の画面の 5xx にしないため（AGENTS.md の「try/catch は種類で分けるときだけ」の例外）。
 * 鍵は anon だけ。UA は見ない（全ての UA に同じ物）。クエリは読まない。
 */
import { buildRawBodyModel } from "../../src/pure/rawBody.js";
import { withClosedVenue } from "../../src/pure/rawBodyVenue.js";
import { withTopScreen } from "../../src/pure/rawBodyTop.js";
import { withDayRaces } from "../../src/pure/rawBodyRaces.js";
import { isBeforeReady } from "../../src/pure/outerAlertPhase.js";
import { filterPicks, listPicks, PICKS_TOP_OPEN } from "../../src/pure/todayAiPicks.js";
import { MORNING_DIGEST_META } from "../../src/data/morningDigestCopy.js";
import { VENUE_SUMMARY_STATS } from "../../src/data/venueSummaryStats.js";
import { VENUE_WATER_PROFILES } from "../../src/data/venueWaterProfiles.js";
import { isOwnShell, STATIC_SHELL_PARAM } from "../../src/pure/shellVersion.js";
import { splitJstDate } from "../../src/pure/jstDate.js";
import { injectPageHead, pageHeadApiRoute, topPageHead, todayPageHead, PAGE_HEAD_VERSION } from "../../src/pure/pageHead.js";
import { getJSTNow } from "../../src/pure/jstDate.js";
import { getJaT } from "./botPage.js";
import { internalApiHeaders } from "./internalApiHeaders.js";
import { PageHtmlFetchError, readDayRaces, readPicksDay } from "./pageHtmlData.js";
import { injectRawBody, renderBodyHtml } from "./pageHtmlRender.js";

export const MAX_S_MAXAGE = 900; // 札が漏れても15分で直る・0時の後に前日が残らない（目安・根拠なし。設計 §12.2）
// 次の締切で切るときの下限。締切は日中ほぼ数分おきにあり、下限が無いと呼び出しが締切の数だけ増える。300秒なら1日の上限は900秒固定の3倍まで（目安・根拠なし）
export const MIN_S_MAXAGE = 300;
const TIMEOUT_MS = 5_000;

const NO_STORE = Object.freeze({
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-cache, no-store, must-revalidate, s-maxage=0",
  "cdn-cache-control": "no-store",
  "vercel-cdn-cache-control": "no-store",
  "x-content-type-options": "nosniff",
});

/** JST の次の0時までの秒（1以上）。日付をまたぐ古い HTML を CDN に残さない */
export function secondsToJstMidnight(nowMs) {
  const jst = getJSTNow(new Date(nowMs));
  const s = jst.getUTCHours() * 3600 + jst.getUTCMinutes() * 60 + jst.getUTCSeconds();
  return Math.max(1, 86400 - s);
}

export const jstDateOf = (nowMs) => getJSTNow(new Date(nowMs)).toISOString().slice(0, 10);

const hhmmOf = (nowMs) => getJSTNow(new Date(nowMs)).toISOString().slice(11, 16);

/** 本文が次に古くなる締切（HH:MM）までの秒。無ければ Infinity */
function secondsUntilDeadline(times, nowMs) {
  const next = times.filter((s) => s && s > hhmmOf(nowMs)).sort()[0];
  if (!next) return Infinity;
  const [h, m] = next.split(":").map(Number);
  return h * 3600 + m * 60 - (86400 - secondsToJstMidnight(nowMs));
}

/** 時刻で変わる本文（トップの次のレース・/today の締切前の行）の次の締切。会場の本文は時刻で変わらない */
function deadlinesOf(kind, { rows, picks }) {
  if (kind === "top") return (rows ?? []).filter((r) => !r.cancelled).map((r) => r.start_time);
  return kind === "today" ? picks.map((it) => it.start_time) : [];
}

/** /today の画面の既定と同じ見せ方（締切前があれば締切前の先頭から、全部過ぎたら全部の先頭から）。行は消さず hidden だけ変える */
function withOpenPicks(model, picks, nowHHMM) {
  if (model.kind !== "today" || model.sections.length === 0) return model;
  const onlyOpen = filterPicks(picks, { onlyOpen: true, venue: null, nowHHMM }).length > 0;
  const visible = new Set(filterPicks(picks, { onlyOpen, venue: null, nowHHMM }).slice(0, PICKS_TOP_OPEN));
  const [section, ...rest] = model.sections;
  const items = section.items.map((item, i) => ({ ...item, hidden: !visible.has(picks[i]) })); // 本文の行は picks と同じ並び
  return { ...model, sections: [{ ...section, items }, ...rest] };
}

/** 成功の応答の見出し。s-maxage は上限と0時までと次の締切（下限つき）の短い方 */
export function successHeaders(kind, nowMs, untilDeadline = Infinity) {
  const sMaxAge = Math.min(MAX_S_MAXAGE, secondsToJstMidnight(nowMs), Math.max(MIN_S_MAXAGE, untilDeadline));
  return {
    "content-type": "text/html; charset=utf-8",
    "cache-control": `public, max-age=0, s-maxage=${sMaxAge}, stale-while-revalidate=0`,
    // CDN 用の2本にも同じ秒数を付ける（人の UA の / ・/today ・/venue/N に vercel.json が付ける CDN-Cache-Control・Vercel-CDN-Cache-Control の no-store を、
    // 関数の応答が鍵ごとに上書きするため。公式は「関数の応答の header は vercel.json の物より優先」。鍵ごとに効くかは未検証。docs/design/raw-html-body/design.md §12.8 P0）
    "cdn-cache-control": `max-age=${sMaxAge}`,
    "vercel-cdn-cache-control": `max-age=${sMaxAge}`,
    "vercel-cache-tag": `page-html,page-html-${kind}`,
    "x-content-type-options": "nosniff",
  };
}

async function fetchText(fetchImpl, url, headers) {
  const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  return res.ok ? await res.text() : null;
}

async function headOf(origin, venueCode, { fetchImpl, env }) {
  const route = pageHeadApiRoute(`/venue/${venueCode}`);
  if (!route) return null;
  const text = await fetchText(fetchImpl, `${origin}${route.apiPath}`, { accept: "application/json", ...internalApiHeaders("page-html", env) });
  const json = text === null ? null : JSON.parse(text);
  return json?.v === PAGE_HEAD_VERSION && json?.kind === route.kind ? json : null;
}

const shortDate = (date) => {
  const { month, day, weekday } = splitJstDate(date);
  return `${month}/${day}(${weekday})`; // 画面（formatDateShortLocalized の ja）と同じ字
};

/** トップ・/today の head は画面の出所（ja の meta・MORNING_DIGEST_META）から純関数で作る。venue は page-head の API */
const staticHead = (kind, t) =>
  kind === "top"
    ? topPageHead({ title: t("meta.title"), description: t("meta.description") })
    : kind === "today"
      ? todayPageHead({ title: MORNING_DIGEST_META.title, description: MORNING_DIGEST_META.description, homeName: "ホーム", pageName: "本日のデータ一覧" })
      : null;

/**
 * 今日の全場の races（多くて1回）。トップは常に、/today は予想が0件のとき、会場はその会場の予想が無いときだけ読む。
 * 読まない・読めないは null（開催なしと言わず、足さない本文を出す。本文ごと落とさない）
 */
async function dayRacesOf({ date, kind, venueCode, dayRead }, { fetchImpl, env, log }) {
  if (kind !== "top") {
    const { predictions } = await dayRead;
    if (predictions.some((p) => kind === "today" || Number(p.race_id.slice(11, 13)) === venueCode)) return null;
  }
  try {
    return await readDayRaces({ date, env, fetchImpl });
  } catch (error) {
    if (!(error instanceof PageHtmlFetchError)) throw error;
    const outcome = kind === "venue" ? "venue_day_unreadable" : "day_races_unreadable";
    log(JSON.stringify({ page_html: kind, outcome, message: error.message.slice(0, 200) }));
    return null;
  }
}

/** races から足す。ほかの会場はあるのにこの会場は0件＝開催なし（全場が0件は言わない）。/today と会場は全場の予想が0件のときだけ足す */
function withRaces(base, { rows, day, kind, venueCode, date, t, nowMs }) {
  if (kind === "top") return withTopScreen(base, { rows, t, nowHHMM: hhmmOf(nowMs) });
  if (!rows?.length) return base;
  const venue = { t, venueCode, stats: VENUE_SUMMARY_STATS, profiles: VENUE_WATER_PROFILES };
  if (kind === "venue" && !rows.some((r) => r.venue_code === venueCode)) return withClosedVenue(base, venue);
  if (day.predictions.length > 0) return base;
  const beforeReady = isBeforeReady(hhmmOf(nowMs));
  return withDayRaces(base, { rows, date, beforeReady, ...venue });
}

/** 組み立て。成功は {shell, html, untilDeadline}、失敗は {shell, reason} */
async function build({ kind, venueCode, origin, nowMs }, deps) {
  const { fetchImpl, env } = deps;
  const date = jstDateOf(nowMs);
  const dayRead = readPicksDay({ date, env, fetchImpl });
  const [shell, day, t, head, rows] = await Promise.all([
    fetchText(fetchImpl, `${origin}/index.html`, { accept: "text/html" }),
    dayRead,
    getJaT(),
    kind === "venue" ? headOf(origin, venueCode, deps) : null,
    dayRacesOf({ date, kind, venueCode, dayRead }, deps),
  ]);
  if (shell === null) return { shell: null, reason: "shell_status" };
  if (!isOwnShell(shell, env)) return { shell, reason: "shell_version" };
  if (kind === "venue" && head === null) return { shell, reason: "head_missing" };
  const venueName = (code) => t(`venues.${code}`);
  const h1 = {
    top: `🏁 ${t("home.todayRaces")} ${shortDate(date)}`,
    today: MORNING_DIGEST_META.h1,
    venue: `🏁 ${venueName(venueCode)} ${t("venueRaceList.todayTitle")}`,
  }[kind];
  const picks = listPicks(day);
  const base = buildRawBodyModel({ kind, date, h1, picks, venueCode, venueName, disclaimer: t("home.disclaimer"), picksReady: day.predictions.length > 0 });
  const model = withRaces(withOpenPicks(base, picks, hhmmOf(nowMs)), { rows, day, kind, venueCode, date, t, nowMs });
  const pageHead = head ?? staticHead(kind, t);
  const withHead = pageHead ? injectPageHead(shell, pageHead) : shell;
  const html = withHead === null ? null : injectRawBody(withHead, renderBodyHtml(model));
  if (html === null) return { shell, reason: "not_injectable" };
  return { shell, html, untilDeadline: secondsUntilDeadline(deadlinesOf(kind, { rows, picks }), nowMs) };
}

/**
 * @param {{kind: "top"|"today"|"venue", venueCode?: number, origin: string, nowMs: number}} request
 * @returns {Promise<{status: number, headers: Record<string,string>, body: string}>}
 */
export async function respondPageHtml(request, deps) {
  let shell = null;
  try {
    const built = await build(request, deps);
    shell = built.shell;
    if (built.html) return { status: 200, headers: successHeaders(request.kind, request.nowMs, built.untilDeadline), body: built.html };
    deps.log(JSON.stringify({ page_html: request.kind, outcome: built.reason }));
  } catch (error) {
    deps.log(JSON.stringify({ page_html: request.kind, outcome: "error", message: String(error?.message ?? error).slice(0, 200) }));
  }
  if (shell === null) {
    try {
      shell = await fetchText(deps.fetchImpl, `${request.origin}/index.html`, { accept: "text/html" });
    } catch {
      shell = null; // 外枠が取れない（上のログに理由がある）。静的な /index.html へ
    }
  }
  return fallback(shell, request, deps.env, NO_STORE);
}

/** 外枠だけを返す応答。取れなければ静的な /index.html へ、自分の配備の物でなければ今のページの静的な外枠へ（古い JS を指す HTML は1回も返さない） */
function fallback(shell, { kind, venueCode }, env, headers) {
  if (shell !== null && isOwnShell(shell, env)) return { status: 200, headers, body: shell };
  const page = { top: "/", today: "/today", venue: `/venue/${venueCode}` }[kind];
  const location = shell === null ? "/index.html" : `${page}?${STATIC_SHELL_PARAM}=static`;
  return { status: 302, headers: { ...headers, location }, body: "" };
}

/** 有効化の札（env.PAGE_HTML_ENABLED が "1"）。既定は止める＝生の本文は 2027-01-04 の SEO の読みの後（段5、オーナー）まで直叩きでも返さない */
export const isPageHtmlEnabled = (env) => env?.PAGE_HTML_ENABLED === "1";

/** 止めているとき: 材料（Supabase・head）は読まず、外枠（今の SPA）だけを no-store＋noindex で返す。外枠が取れなければ静的な /index.html へ 302 */
export async function respondDisabled({ origin, kind, venueCode }, { fetchImpl, env }) {
  const headers = { ...NO_STORE, "x-robots-tag": "noindex" };
  let shell = null;
  try {
    shell = await fetchText(fetchImpl, `${origin}/index.html`, { accept: "text/html" });
  } catch {
    shell = null; // 外枠が取れない。静的な /index.html へ
  }
  return fallback(shell, { kind, venueCode }, env, headers);
}

const VENUE_PATH = /\/(?:venue\/)?(\d{1,2})\/?$/;

/** 外枠を取る origin（x-forwarded-proto・host から。host の形が違えば null） */
function originOf(headers) {
  const proto = String(headers["x-forwarded-proto"] ?? "https").split(",")[0].trim() === "http" ? "http" : "https";
  const host = String(headers["x-forwarded-host"] ?? headers.host ?? "").split(",")[0].trim();
  return /^[A-Za-z0-9.:-]+$/.test(host) ? `${proto}://${host}` : null;
}

/**
 * クエリ違いの直叩き（?x=N）で毎回 Supabase を4表読ませない: CDN のキーにクエリが入るので、知らないクエリは材料を読まずにクエリ無しのパスへ戻す
 * （rewrite 経由は middleware がクエリを落とす）。動的ルートの [code] は Vercel が付ける形があるので会場だけ許す（未検証のため安全側）
 */
function unknownQueryRedirect(kind, url) {
  const allowed = kind === "venue" ? ["code"] : [];
  if (![...url.searchParams.keys()].some((k) => !allowed.includes(k))) return null;
  return { status: 308, headers: { ...NO_STORE, location: url.pathname, "x-robots-tag": "noindex" }, body: "" };
}

/** 会場コード（venue のパスの末尾。1〜24・0埋めなし）。会場でない種類は null、形が違えば NaN */
function venueCodeOf(kind, pathname) {
  if (kind !== "venue") return null;
  const code = VENUE_PATH.exec(pathname)?.[1];
  const n = Number(code);
  return code && n >= 1 && n <= 24 && String(n) === code ? n : Number.NaN;
}

/** リクエストの検査（メソッド・クエリ・会場コード・host）。通れば要求の形、通らなければ応答 */
export function checkRequest(kind, req) {
  if (req.method !== "GET" && req.method !== "HEAD") return { out: { status: 405, headers: { allow: "GET, HEAD", ...NO_STORE }, body: "" } };
  const url = new URL(req.url, "http://x");
  const redirect = unknownQueryRedirect(kind, url);
  if (redirect) return { out: redirect };
  const venueCode = venueCodeOf(kind, url.pathname);
  const origin = originOf(req.headers);
  if (Number.isNaN(venueCode) || origin === null) return { out: { status: 404, headers: NO_STORE, body: "" } };
  return { venueCode, origin };
}

/** Node の (req, res) の関数。kind は入口のファイルが決める。会場コードはパスの末尾（1〜24。0埋め・範囲外・数字以外は404） */
export function createPageHtmlHandler(kind, { fetchImpl = (...a) => fetch(...a), env = process.env, now = Date.now, log = console.log } = {}) {
  return async function handler(req, res) {
    const checked = checkRequest(kind, req);
    const out = checked.out ?? (isPageHtmlEnabled(env)
      ? await respondPageHtml({ kind, venueCode: checked.venueCode, origin: checked.origin, nowMs: now() }, { fetchImpl, env, log })
      : await respondDisabled({ kind, ...checked }, { fetchImpl, env }));
    res.statusCode = out.status;
    for (const [k, v] of Object.entries(out.headers)) res.setHeader(k, v);
    res.end(req.method === "HEAD" ? undefined : out.body);
  };
}
