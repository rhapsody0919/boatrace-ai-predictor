/**
 * 生の HTML の head の材料の関数: 節のページ（/api/page-head/v1/meet/{会場}-{初日}。設計は docs/adr の「生の HTML にページごとの head」、BOA-1748）。
 *
 * 人の画面（src/pages/MeetPage.jsx の MeetPageView）と同じ ja の訳の文（meetPage.metaTitle・metaDescription）・同じ canonical・
 * 同じパンくずで、節名は race_series の title を NFKC でそろえた物（画面の normalizeTitle と同じ）。
 * - 差し込むのは、画面が索引させる節（race_series に行があり、title があり、grade が SG・G1・G2 で、グランプリ等の対象外の題でなく、
 *   初日が JST の今日より後でない）だけ。ほかは 404・no-store で素通り（今の外枠）。
 *   画面は節名が無いと「{M/D}開幕の節」を出し、対象外・開幕前は noindex にする。生の head をそれと食い違わせないため
 * - 正常: 200 の JSON（s-maxage=86400。race_series の題・グレードは節の間に変わらない）。読みの失敗・壊れた行: 503・no-store
 * - 鍵は anon キーだけ（VITE_SUPABASE_ANON_KEY か SUPABASE_ANON_KEY）
 */
import { readFileSync } from "node:fs";
import { PAGE_HEAD_VERSION } from "./pageHeadApi.js";
import { getDaysAgoJST } from "../../src/pure/jstDate.js";
import { makeMeet } from "../../src/pure/meetModel.js";
import { isOutOfScopeMeetTitle, MEET_PAGE_GRADES } from "../../src/pure/meetPageScope.js";
import { breadcrumbListLd } from "../../src/pure/pageHead.js";

export const MEET_HEAD_HEADERS = Object.freeze({
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control":
    "public, max-age=0, s-maxage=86400, stale-while-revalidate=3600, stale-if-error=3600",
});
const NO_STORE = Object.freeze({ "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
const UNAVAILABLE = Object.freeze({ ...NO_STORE, "Retry-After": "300" });
const MEET_PATH = /^\/api\/page-head\/v1\/meet\/([1-9]|1\d|2[0-4])-(\d{4}-\d{2}-\d{2})$/;
const FETCH_TIMEOUT_MS = 4_000;
const SITE_ORIGIN = "https://www.boat-ai.jp";
const SERIES_COLUMNS = "venue_code,start_date,end_date,total_days,class_code,kind,title,grade";

/** 材料の読みの失敗（503 にする） */
export class MeetHeadFetchError extends Error {
  constructor(message) {
    super(message);
    this.name = "MeetHeadFetchError";
  }
}

/**
 * race_series の1行（無ければ null）を読む関数を作る
 * @param {{fetchImpl?: typeof fetch, env?: Record<string, string|undefined>}} [options]
 * @returns {(venueCode: number, startDate: string) => Promise<object|null>}
 */
export function createMeetSource({ fetchImpl = (...args) => fetch(...args), env = process.env } = {}) {
  return async function getSeries(venueCode, startDate) {
    const base = env.VITE_SUPABASE_URL || env.SUPABASE_URL;
    const key = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY;
    if (!base || !key) throw new MeetHeadFetchError("Supabase の URL か anon キーが無い");
    const query = `venue_code=eq.${venueCode}&start_date=eq.${startDate}&select=${SERIES_COLUMNS}&limit=1`;
    let res;
    try {
      res = await fetchImpl(`${String(base).replace(/\/$/, "")}/rest/v1/race_series?${query}`, {
        headers: { apikey: key, Authorization: `Bearer ${key}`, accept: "application/json" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch (e) {
      throw new MeetHeadFetchError(`race_series を取れない: ${e?.message ?? e}`);
    }
    if (!res.ok) throw new MeetHeadFetchError(`race_series が HTTP ${res.status}`);
    const rows = await res.json().catch(() => null);
    if (!Array.isArray(rows)) throw new MeetHeadFetchError("race_series の応答が配列でない");
    try {
      return rows[0] ? makeMeet(rows[0]) : null;
    } catch (e) {
      throw new MeetHeadFetchError(`race_series の行が壊れている: ${e?.message ?? e}`);
    }
  };
}

// i18next の {{名}} の差し込み（src/i18n.js は escapeValue: false なので字のまま入れる）
const fill = (template, values) => template.replace(/\{\{(\w+)\}\}/g, (_m, name) => values[name] ?? "");

/**
 * 節の head（材料から組む純な部分）。画面が索引させない節・節名が無い節は null
 * @param {object|null} series - race_series の行（makeMeet を通した物）
 * @param {{venueCode: number, startDate: string, today: string, ja: object}} ctx - ja は ja の common.json
 */
export function meetHeadOf(series, { venueCode, startDate, today, ja }) {
  const name = series?.title ? series.title.normalize("NFKC").trim() : "";
  if (!name || !MEET_PAGE_GRADES.includes(series.grade) || isOutOfScopeMeetTitle(name)) return null;
  if (startDate > today) return null;
  const venue = ja.venues?.[String(venueCode)];
  const { metaTitle, metaDescription } = ja.meetPage ?? {};
  if (!venue || !metaTitle || !metaDescription) return null;
  const path = `/venue/${venueCode}/meet/${startDate}`;
  const ld = breadcrumbListLd([
    { name: ja.analysisPage?.breadcrumbHome, url: "/" },
    { name: venue, url: `/venue/${venueCode}` },
    { name, url: path },
  ]);
  return {
    title: fill(metaTitle, { venue, series: name }),
    description: fill(metaDescription, { venue, series: name }),
    canonical: `${SITE_ORIGIN}${path}`,
    jsonLd: ld ? [ld] : [],
  };
}

const plain = (status, headers, body) => ({ status, headers, body });

/**
 * @param {{method?: string, url?: string}} req
 * @param {{getSeries: (venueCode: number, startDate: string) => Promise<object|null>, today: () => string, getJa: () => object}} deps
 */
export async function respondMeetHead({ method, url }, { getSeries, today, getJa }) {
  if (method !== "GET" && method !== "HEAD") {
    return plain(405, { ...NO_STORE, Allow: "GET, HEAD" }, "405 Method Not Allowed\n");
  }
  let pathname = "";
  try {
    pathname = new URL(url ?? "", "http://localhost").pathname;
  } catch {
    pathname = ""; // 読めない URL は形の外（404）
  }
  const m = MEET_PATH.exec(pathname);
  if (!m) return plain(404, NO_STORE, "404 Not Found\n");
  const venueCode = Number(m[1]);
  const startDate = m[2];
  try {
    const series = await getSeries(venueCode, startDate);
    const head = meetHeadOf(series, { venueCode, startDate, today: today(), ja: getJa() });
    // 画面が索引させない節・節名の無い節。CDN に残さない（節名が後から入ったら次の要求で差し込む）
    if (!head) return plain(404, NO_STORE, "404 Not Found\n");
    return plain(200, MEET_HEAD_HEADERS, JSON.stringify({ v: PAGE_HEAD_VERSION, kind: "meet", ...head }));
  } catch (e) {
    console.error(`[page-head] meet ${venueCode}-${startDate}: 503 ${e?.name}: ${e?.message}`);
    return plain(503, UNAVAILABLE, "503 Service Unavailable\n");
  }
}

// ja の訳（静的なパスで読む。vercel.json の api/page-head の includeFiles に入っている）
let jaCommon = null;
const bundledJa = () =>
  (jaCommon ??= JSON.parse(readFileSync(new URL("../../src/locales/ja/common.json", import.meta.url), "utf8")));

const defaultSource = createMeetSource();

/** Vercel の Node 関数のハンドラ（req, res）。deps は verify で差し替える */
export function createMeetHeadHandler({
  getSeries = defaultSource,
  today = () => getDaysAgoJST(0),
  getJa = bundledJa,
} = {}) {
  return async function handler(req, res) {
    const { status, headers, body } = await respondMeetHead({ method: req.method, url: req.url }, { getSeries, today, getJa });
    res.statusCode = status;
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    res.end(req.method === "HEAD" ? undefined : body);
  };
}
