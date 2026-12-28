/**
 * 生の HTML の本文（/api/page-html/*）への rewrite の判定（middleware.js の枝。docs/design/raw-html-body/design.md §12.2・§12.6、段4a）。
 * 純関数。入切は2つの環境変数の**両方**: PAGE_HTML_ENABLED が "1"（関数 api/_lib/pageHtml.js の入切と同じ札。"1" でなければ KINDS に何が入っていても rewrite しない＝
 * 関数の「切」の応答（外枠＋noindex＋no-store）がトップ・/today・会場の人と検索のクローラーに出る事故を防ぐ）と、PAGE_HTML_KINDS（rewrite する種類をカンマ区切り: venue・today・top。未設定・空は rewrite しない＝今のまま）。
 * 対象は日本語の / ・ /today ・ /venue/{1〜24}（言語版は対象外）。/today?date= は人の画面がその日を出すので rewrite しない。
 * ?shell=（関数が外枠の版が合わずに戻した印）は rewrite しない＝静的な外枠を出す。
 * rewrite 先はパスだけ（クエリは落とす。utm_* で CDN のキーを増やさない）。AI の UA・bingbot 等の bot-page は middleware の前の枝が先に勝つ。
 */
import { STATIC_SHELL_PARAM } from "../../src/pure/shellVersion.js";

export const PAGE_HTML_KIND_NAMES = Object.freeze(["venue", "today", "top"]);

/** 環境変数の値から有効な種類の集合（知らない名前は捨てる） */
export function pageHtmlKindsOf(value) {
  return new Set(String(value ?? "").split(",").map((s) => s.trim()).filter((s) => PAGE_HTML_KIND_NAMES.includes(s)));
}

/**
 * @param {{method: string, pathname: string, search: string}} request
 * @param {Record<string, string|undefined>} env
 * @returns {string|null} rewrite 先のパス。対象外・切なら null
 */
export function pageHtmlTarget({ method, pathname, search }, env) {
  if (method !== "GET" && method !== "HEAD") return null;
  if (env?.PAGE_HTML_ENABLED !== "1") return null;
  const kinds = pageHtmlKindsOf(env?.PAGE_HTML_KINDS);
  if (kinds.size === 0) return null;
  if (new URLSearchParams(search).has(STATIC_SHELL_PARAM)) return null;
  if (pathname === "/") return kinds.has("top") ? "/api/page-html/top" : null;
  if (pathname === "/today") return kinds.has("today") && !new URLSearchParams(search).has("date") ? "/api/page-html/today" : null;
  const venue = /^\/venue\/([1-9]|1\d|2[0-4])$/.exec(pathname);
  return venue && kinds.has("venue") ? `/api/page-html/venue/${venue[1]}` : null;
}
