// 選手ページの「ニュース」の節を出したい試験のための、掲載が新しい記事1件の差し替え。
// 選手 4320 の録画の記事は 2026-08-25 で、録画の時計（2026-12-05）では102日前になり、90日の絞りで
// 節ごと出なくなった（オーナー承認 2026-12-16）。節が出ることを見たい試験は、この差し替えで
// 録画の時計の4日前の記事を返す。記事が古い側は e2e/racer-small-fixes.spec.js が録画のまま見る。
export const FRESH_NEWS_PUBLISHED_AT = "2026-12-01T09:00:00+09:00";

// 差し替えるのは 4320 の記事だけ（ほかの選手は録画のまま。ニュースが0件の選手の試験を崩さない）
export const routeFreshNews = (page) =>
  page.route("**/rest/v1/racer_news*", (route) => {
    if (!/racer_id=eq\.4320/.test(route.request().url())) return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify([
        {
          id: 1,
          title: "試験用の記事",
          summary: "試験用の要約",
          source_url: "https://example.com/",
          source_name: "試験",
          published_at: FRESH_NEWS_PUBLISHED_AT,
          created_at: FRESH_NEWS_PUBLISHED_AT,
        },
      ]),
    });
  });
