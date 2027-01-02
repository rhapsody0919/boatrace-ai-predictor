/**
 * build の時に本文を入れた記事（main.jsx の data-prerender）を引き継ぐ前の用意（docs/adr/0125 の決定5）。
 * 本文・図・描画の塊が1つでも取れなければ throw する。呼び手は描かず、静的な本文を残す
 */
import { loadBlogCharts } from "../../utils/blogChartLoader.js";
import { setArticleInitialData } from "./articleInitialData.js";

/** HTML の印が今のパスの記事なら記事の id。違う（別のパスにこの HTML が返った等）・印が無いなら null */
export function prerenderedArticleId(mark, pathname) {
  if (!mark || mark !== pathname.replace(/\/$/, "")) return null;
  return mark.match(/^\/blog\/([a-z0-9-]+)$/i)?.[1] ?? null;
}

/** 別のパスに記事の HTML が返った時、その記事の head を外す（描き直す画面が自分の物を足すので2本になる） */
export function dropArticleHead(doc) {
  doc.head
    .querySelectorAll('meta[name="description"], link[rel="canonical"], meta[property="og:url"]')
    .forEach((element) => element.remove());
}

export async function prepareArticle(id) {
  const mdPath = `/blog/${id}.md`;
  const [response, body] = await Promise.all([fetch(mdPath), import("./ArticleBody.jsx")]);
  if (!response.ok) throw new Error(`記事の本文の取得に失敗（${response.status}）: ${mdPath}`);
  const content = await response.text();
  const charts = await loadBlogCharts(content);
  const broken = [...charts].filter(([, chart]) => chart.error).map(([src]) => src);
  if (broken.length > 0) throw new Error(`図が取れない: ${broken.join(", ")}`);
  setArticleInitialData({ mdPath, content, charts, renderBody: body.default });
}
