/**
 * 検索から外す記事の表（記事の本文と URL は残す）。ここに id を足すと、sitemap から消え、記事のページが noindex
 * （meta と middleware.js の X-Robots-Tag）と、代わりに見るページの案内を出す。行を消せば戻る。
 * canonical は自分自身のまま、robots.txt では止めない（止めると noindex が読まれない）。
 * middleware（Edge）も読むので、何も import しないこと。
 *
 * 記事の id（public/blog/{id}.md）: {
 *   seeInstead?: { path: "/venue/9", label: "津の会場ページ" }, // path は ja のパス、label は案内のリンクの字
 *   oldModel?: true, // 数字が旧モデルの実績の記事。案内の文が変わる
 * }
 */
// 旧モデルの実績のレポート（オーナー 2026-12-28）
const ACCURACY = { path: "/accuracy", label: "イン崩れ注意度の実績" };
export const BLOG_SEARCH_EXCLUSIONS = {
  "weekly-report-1210": { oldModel: true, seeInstead: ACCURACY },
  "weekly-report-1210-1214": { oldModel: true, seeInstead: ACCURACY },
  "weekly-report-1215-1221": { oldModel: true, seeInstead: ACCURACY },
  "weekly-report-1222-1228": { oldModel: true, seeInstead: ACCURACY },
  "monthly-report-202601": { oldModel: true, seeInstead: ACCURACY },
  "monthly-report-202603": { oldModel: true, seeInstead: ACCURACY },
  "venue-monthly-202512": { oldModel: true, seeInstead: ACCURACY },
  "10000-races-analysis": { oldModel: true, seeInstead: ACCURACY },
};

export function blogSearchExclusion(id) {
  return Object.hasOwn(BLOG_SEARCH_EXCLUSIONS, id)
    ? BLOG_SEARCH_EXCLUSIONS[id]
    : null;
}

// 記事のページ（末尾の / の有無）と、配っている本文の .md
const BLOG_POST_PATH = /^\/blog\/([a-z0-9-]+)(?:\.md|\/)?$/;

/** 外した記事の応答に足すヘッダ。それ以外は null */
export function blogRobotsHeaders(pathname) {
  const id = pathname.match(BLOG_POST_PATH)?.[1];
  return id && blogSearchExclusion(id) ? { "x-robots-tag": "noindex" } : null;
}
