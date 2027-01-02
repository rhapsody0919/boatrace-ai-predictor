// 記事1本を、画面と同じ部品で HTML の文字にする口（docs/adr/0125）。vite build --ssr で束ね、
// scripts/aiSnapshots/prerenderArticles.js が呼ぶ。ブラウザの束には入らない
import { StrictMode } from "react";
import { prerender } from "react-dom/static";
import { StaticRouter } from "react-router-dom";
import "./i18n";
import AppRouter from "./AppRouter.jsx";
import renderArticleBody from "./components/blog/ArticleBody.jsx";
import { blogSearchExclusion } from "./config/blogSearchExclusions.js";
import { allBlogPosts } from "./data/blogPosts";
import { setArticleInitialData } from "./components/blog/articleInitialData.js";
import { loadBlogCharts } from "./utils/blogChartLoader.js";

export const articleIds = allBlogPosts.map((post) => post.id);
/** 検索から外した記事か（画面の useRobotsMeta と同じ判定） */
export const isNoindex = (id) => Boolean(blogSearchExclusion(id));

/**
 * ja の記事を描く。React が head へ上げる title・meta・link は、返す文字の頭に並ぶ。
 * 図が1つでも取れない・描画で例外が出る時は throw する（失敗の表示を静的な HTML に焼き込まない）
 */
export async function renderArticle({ id, content }) {
  const charts = await loadBlogCharts(content);
  const broken = [...charts].filter(([, chart]) => chart.error).map(([src]) => src);
  if (broken.length > 0) throw new Error(`図が取れない: ${broken.join(", ")}`);

  setArticleInitialData({ mdPath: `/blog/${id}.md`, content, charts, renderBody: renderArticleBody });
  const errors = [];
  try {
    const { prelude } = await prerender(
      <StrictMode>
        <StaticRouter location={`/blog/${id}`}>
          <AppRouter />
        </StaticRouter>
      </StrictMode>,
      { onError: (error) => errors.push(error) },
    );
    const html = await new Response(prelude).text();
    if (errors.length > 0) throw new Error(`描画に失敗（${errors.length}件）: /blog/${id}`, { cause: errors[0] });
    return html;
  } finally {
    setArticleInitialData(null);
  }
}
