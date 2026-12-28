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

// 薄い会場ガイド（オーナー 2026-12-28）。venue-tsu・venue-kiryu・venue-edogawa は残す
Object.assign(BLOG_SEARCH_EXCLUSIONS, {
  "venue-amagasaki": {
    seeInstead: {
      path: "/blog/amagasaki-water-wind-guide",
      label: "尼崎の水面と風の記事",
    },
  },
  "venue-fukuoka": {
    seeInstead: {
      path: "/blog/fukuoka-water-wind-guide",
      label: "福岡の水面と風の記事",
    },
  },
  "venue-gamagori": {
    seeInstead: {
      path: "/blog/gamagori-makuri-wind-guide",
      label: "蒲郡の水面と風の記事",
    },
  },
  "venue-hamanako": {
    seeInstead: { path: "/venue/6", label: "浜名湖の会場ページ" },
  },
  "venue-karatsu": {
    seeInstead: {
      path: "/blog/karatsu-water-wind-guide",
      label: "唐津の水面と風の記事",
    },
  },
  "venue-kojima": {
    seeInstead: {
      path: "/blog/kojima-water-wind-guide",
      label: "児島の水面と風の記事",
    },
  },
  "venue-marugame": {
    seeInstead: {
      path: "/blog/marugame-water-wind-guide",
      label: "丸亀の水面と風の記事",
    },
  },
  "venue-mikuni": {
    seeInstead: {
      path: "/blog/mikuni-water-wind-guide",
      label: "三国の水面と風の記事",
    },
  },
  "venue-miyajima": {
    seeInstead: {
      path: "/blog/miyajima-water-wind-guide",
      label: "宮島の水面と風の記事",
    },
  },
  "venue-naruto": {
    seeInstead: {
      path: "/blog/naruto-water-wind-guide",
      label: "鳴門の水面と風の記事",
    },
  },
  "venue-omura": {
    seeInstead: {
      path: "/blog/omura-wind-direction-guide",
      label: "大村の特徴と風の記事",
    },
  },
  "venue-shimonoseki": {
    seeInstead: {
      path: "/blog/shimonoseki-water-wind-guide",
      label: "下関の水面と風の記事",
    },
  },
  "venue-tamagawa": {
    seeInstead: { path: "/venue/5", label: "多摩川の会場ページ" },
  },
  "venue-tokoname": {
    seeInstead: {
      path: "/blog/tokoname-makuri-wind-guide",
      label: "常滑の水面と風の記事",
    },
  },
  "venue-wakamatsu": {
    seeInstead: {
      path: "/blog/wakamatsu-water-wind-guide",
      label: "若松の水面と風の記事",
    },
  },
});
