/**
 * 日中の照合（scripts/maintenance/verify-bot-html-parity.js）の、応答1つ分の判定（純粋な関数）。
 * 検証: scripts/maintenance/verify-bot-html-parity-response.js
 *
 * 人の UA に返ってよい形は2つ:
 * - SPA の外枠（#root が空）
 * - 本文入りの HTML（api/_lib/pageHtml.js。/・/today・/venue/N だけ）。環境変数 PAGE_HTML_KINDS で入り切りし、
 *   材料が取れないときは外枠に戻るので、この3種類のページではどちらも正しい
 */
import * as cheerio from "cheerio";
import { classifyHtml } from "./botHtmlParity.js";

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

/** 本文入りの HTML の中身の不備（無ければ null） */
function pageHtmlProblem($, pathname) {
  const kind = pageHtmlKindOf(pathname);
  if (!kind) return "本文入りの HTML を返す対象でないページに本文がある";
  const root = $("#root").children();
  const mark = root.attr("data-raw-body") ?? "";
  if (root.length !== 1 || !new RegExp(`^${kind}:[0-9a-f]{12}$`).test(mark)) {
    return `#root の中身が ${kind} の本文1つでない（data-raw-body="${mark}"）`;
  }
  if (!root.find("h1").text().trim()) return "本文の h1 が空";
  if (root.find("a[href]").length === 0) return "本文にリンクが無い";
  if (canonicalPathOf($) !== pathname) return "canonical がこのページでない";
  return null;
}

/**
 * 人の UA（Googlebot も同じ物を受ける）への応答の不備。無ければ null
 *
 * @param {string} pathname
 * @param {{status: number, body: string}} res
 */
export function humanResponseProblem(pathname, { status, body }) {
  if (status !== 200) return `HTTP ${status}`;
  const kind = classifyHtml(body);
  if (kind === "bot") return "ボット向け HTML が返る";
  if (kind === "unknown") return "SPA の外枠でも本文入りの HTML でもない";
  const $ = cheerio.load(body);
  if ($('script[type="module"][src]').length === 0) {
    return "アプリの起動の script が無い";
  }
  return kind === "page-html" ? pageHtmlProblem($, pathname) : null;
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
