/**
 * IndexNow（Bing など、IndexNow を読む検索エンジンへ「更新した URL」を知らせる。仕様: https://www.indexnow.org/documentation）。
 * Vercel Cron（api/cron/indexnow-submit.js）が1日1回呼ぶ。公開した sitemap.xml の lastmod が「今日（JST）以降」の URL だけを
 * POST 1回（上限 10,000 件）で送る。送り先 api.indexnow.org に送ると参加の全エンジンへ共有される（仕様の「Requirement for search engines」）。
 *
 * 鍵: 環境変数 INDEXNOW_KEY（8〜128 字、英数字とハイフン）。値は repo に置かない。鍵ファイル {key}.txt は
 * api/indexnow-key.js が同じ環境変数から返す（vercel.json の rewrite はオーナーが足す。手順はこの機能の PR 本文）。
 * 応答: 200・202 は受理。403（鍵が合わない）・422（URL が host に属さない）・429（送りすぎ）は error にして次の日に任せる。
 */

export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
export const SITE_HOST = "www.boat-ai.jp";
export const SITEMAP_URL = `https://${SITE_HOST}/sitemap.xml`;
// 仕様の上限は 10,000 件。レース詳細が大半なので、送りすぎ（429）を避けて下げる
export const MAX_URLS_PER_RUN = 1000;
export const KEY_PATTERN = /^[A-Za-z0-9-]{8,128}$/;
const REQUEST_TIMEOUT_MS = 15 * 1000;

const decodeXml = (s) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");

/** sitemap の <url> ごとの {loc, lastmod}（lastmod が無ければ null）。hreflang の xhtml:link は読まない */
export function parseSitemap(xml) {
  return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].flatMap(([, block]) => {
    const loc = /<loc>([^<]+)<\/loc>/.exec(block)?.[1];
    if (!loc) return [];
    const lastmod = /<lastmod>([^<]+)<\/lastmod>/.exec(block)?.[1] ?? null;
    return [{ loc: decodeXml(loc.trim()), lastmod: lastmod?.trim().slice(0, 10) ?? null }];
  });
}

/** JST の日付 YYYY-MM-DD */
export const jstDate = (now) => new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);

/** lastmod が sinceDate 以降で、自分の host の URL だけ。上限を超えた分は切り捨て、切ったことを truncated で返す */
export function pickChangedUrls(entries, { sinceDate, host = SITE_HOST, cap = MAX_URLS_PER_RUN }) {
  const picked = entries
    .filter((e) => e.lastmod !== null && e.lastmod >= sinceDate)
    .filter((e) => {
      try {
        return new URL(e.loc).host === host;
      } catch {
        return false;
      }
    })
    .map((e) => e.loc);
  return { urls: picked.slice(0, cap), found: picked.length, truncated: picked.length > cap };
}

export const buildPayload = ({ key, urls, host = SITE_HOST }) => ({
  host,
  key,
  keyLocation: `https://${host}/${key}.txt`,
  urlList: urls,
});

async function postJson(fetchImpl, url, body) {
  return fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

/** cronWrapper の run（ctx.mode が shadow なら送らず、送るはずだった件数だけ返す） */
export function createIndexNowRun({ fetchImpl = fetch, env = process.env } = {}) {
  return async (ctx) => {
    const key = env.INDEXNOW_KEY ?? "";
    if (!KEY_PATTERN.test(key)) {
      return { outcome: "error", error: "INDEXNOW_KEY が未設定、または形が違う（8〜128 字の英数字とハイフン）" };
    }
    const res = await fetchImpl(SITEMAP_URL, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!res.ok) return { outcome: "error", error: `sitemap.xml を読めなかった（HTTP ${res.status}）` };
    const sinceDate = jstDate(ctx.now());
    const picked = pickChangedUrls(parseSitemap(await res.text()), { sinceDate });
    const report = { sinceDate, found: picked.found, sent: 0, truncated: picked.truncated, mode: ctx.mode };
    if (picked.urls.length === 0) return { report: { ...report, skipped: "no_changed_urls" } };
    if (ctx.mode !== "live") return { report: { ...report, wouldSend: picked.urls.length } };

    const post = await postJson(fetchImpl, INDEXNOW_ENDPOINT, buildPayload({ key, urls: picked.urls }));
    if (post.status !== 200 && post.status !== 202) {
      return { outcome: "error", error: `IndexNow が HTTP ${post.status} を返した（403=鍵ファイルが読めない・422=URL が host に属さない・429=送りすぎ）` };
    }
    return { rowsWritten: 0, rowsParsed: picked.urls.length, report: { ...report, sent: picked.urls.length, status: post.status } };
  };
}
