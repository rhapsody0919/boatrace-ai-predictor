/**
 * 日中の照合（scripts/maintenance/verify-bot-html-parity.js）の、応答1つ分の判定（純粋な関数）。
 * 検証: scripts/maintenance/verify-bot-html-parity-response.js
 *
 * 人の UA に返ってよい形は2つ:
 * - SPA の外枠（#root が空）
 * - 本文入りの HTML（api/_lib/pageHtml.js。/・/today・/venue/N だけ）。環境変数 PAGE_HTML_KINDS で入り切りし、
 *   材料が取れないときは外枠に戻るので、この3種類のページではどちらも正しい
 */
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";
import { classifyHtml } from "./botHtmlParity.js";
import { getJSTNow, splitJstDate } from "../../src/pure/jstDate.js";

// 本文の関数（api/_lib/pageHtml.js）と同じ ja の訳。断りの文と会場名の照らしに使う
const ja = JSON.parse(
  readFileSync(new URL("../../src/locales/ja/common.json", import.meta.url), "utf8"),
);

/** 本文の関数が出す断りの文（ja の home.disclaimer） */
export const HOME_DISCLAIMER = ja.home.disclaimer;

/** 本文入りの HTML を人に返すページなら、その種類（data-raw-body の頭）。対象でなければ null */
export function pageHtmlKindOf(pathname) {
  if (pathname === "/") return "top";
  if (pathname === "/today") return "today";
  return /^\/venue\/([1-9]|1\d|2[0-4])$/.test(pathname) ? "venue" : null;
}

const canonicalPathOf = ($) => {
  try {
    return new URL($('link[rel="canonical"]').attr("href")).pathname;
  } catch {
    return null;
  }
};

/** 本文の会場・日付の食い違い（別の会場・前日の本文が出ていないか。無ければ null） */
function placeAndDayProblem(root, pathname, nowMs) {
  const today = getJSTNow(new Date(nowMs)).toISOString().slice(0, 10);
  const h1 = root.find("h1").text();
  const code = /^\/venue\/(\d+)$/.exec(pathname)?.[1];
  if (code && !h1.includes(ja.venues[code])) return "h1 の会場がこのページでない";
  const { month, day } = splitJstDate(today);
  if (pathname === "/" && !h1.includes(`${month}/${day}(`)) return "h1 の日付が今日でない";
  for (const a of root.find('a[href^="/race/"]').toArray()) {
    const [, date, venue] =
      /^\/race\/(\d{4}-\d{2}-\d{2})-(\d{2})-/.exec(a.attribs.href) ?? [];
    if (date !== today) return `今日でないレースへのリンクがある（${a.attribs.href}）`;
    if (code && Number(venue) !== Number(code)) return `別の会場のレースへのリンクがある（${a.attribs.href}）`;
  }
  return null;
}

/** 本文入りの HTML の中身の不備（無ければ null） */
function pageHtmlProblem($, pathname, nowMs) {
  const kind = pageHtmlKindOf(pathname);
  if (!kind) return "本文入りの HTML を返す対象でないページに本文がある";
  const root = $("#root").children();
  const mark = root.attr("data-raw-body") ?? "";
  if (root.length !== 1 || !new RegExp(`^${kind}:[0-9a-f]{12}$`).test(mark)) {
    return `#root の中身が ${kind} の本文1つでない（data-raw-body="${mark}"）`;
  }
  if (!root.find("h1").text().trim()) return "本文の h1 が空";
  if (root.find("a[href]").length === 0) return "本文にリンクが無い";
  if (
    root.find("section").length === 0 &&
    !root.children("p").last().text().startsWith(HOME_DISCLAIMER)
  ) {
    return "節が無いのに断りの文も無い";
  }
  if (canonicalPathOf($) !== pathname) return "canonical がこのページでない";
  return placeAndDayProblem(root, pathname, nowMs);
}

/**
 * 人の UA（Googlebot も同じ物を受ける）への応答の不備。無ければ null
 *
 * @param {string} pathname
 * @param {{status: number, body: string}} res
 * @param {number} [nowMs] 本文の日付を照らす今の時刻
 */
export function humanResponseProblem(pathname, { status, body }, nowMs = Date.now()) {
  if (status !== 200) return `HTTP ${status}`;
  const kind = classifyHtml(body);
  if (kind === "bot") return "ボット向け HTML が返る";
  if (kind === "unknown") return "SPA の外枠でも本文入りの HTML でもない";
  const $ = cheerio.load(body);
  if ($('script[type="module"][src]').length === 0) {
    return "アプリの起動の script が無い";
  }
  return kind === "page-html" ? pageHtmlProblem($, pathname, nowMs) : null;
}

// ボットの関数の CDN は s-maxage=300・stale-while-revalidate=60、材料の /api/races/today も同じ。これより古い物には合わせない
const MAX_ALIGN_MS = 10 * 60_000;

/**
 * ボット向け HTML が作られた時刻（応答の date から age を引く）。人の画面の時計をこの時刻にそろえ、
 * 取った後に締切が過ぎて「次のレース」が替わるのを食い違いにしない。
 * 分からない・10分より古いときは nowMs（合わせずに、古さは照合に出す）
 *
 * @param {{get: (name: string) => string|null}} headers
 * @param {number} nowMs
 */
export function generatedAtMs(headers, nowMs) {
  const at =
    Date.parse(headers.get("date") ?? "") - Number(headers.get("age") ?? 0) * 1000;
  return Number.isFinite(at) && nowMs - at <= MAX_ALIGN_MS && at <= nowMs
    ? at
    : nowMs;
}

/**
 * このモジュール（moduleUrl）が node の起動の対象（argv1）か。symlink を通る起動でも実体で比べる。
 * 判定できないときは true（照合が黙って走らず終了コード 0 になるより、走らせる側に倒す）
 *
 * @param {string|undefined} argv1 process.argv[1]
 * @param {string} moduleUrl import.meta.url
 */
export function isDirectRun(argv1, moduleUrl, realpath = realpathSync) {
  if (!argv1) return true;
  try {
    return realpath(argv1) === realpath(fileURLToPath(moduleUrl));
  } catch {
    return true;
  }
}
