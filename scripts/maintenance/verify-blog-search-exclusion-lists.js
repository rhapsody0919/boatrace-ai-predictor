/**
 * 検索から外す印の付いた記事は、ブログ一覧・関連記事・トップ・会場ページの記事欄・llms.txt に出ず、記事そのものは引けて（本文と URL は残る）
 * ボット向けの描画済み HTML も作り続けること。印の無い記事の並びは変わらないこと。DB・ネットには繋がず、時計にも依らない。
 */
import assert from "node:assert/strict";
import { BLOG_SEARCH_EXCLUSIONS } from "../../src/config/blogSearchExclusions.js";

// 一覧は読み込みの時に決まるので、印を足してから読み込む。印は実在する featured の記事（翻訳あり）
const MARKED = "10000-races-analysis";
for (const key of Object.keys(BLOG_SEARCH_EXCLUSIONS)) delete BLOG_SEARCH_EXCLUSIONS[key];
BLOG_SEARCH_EXCLUSIONS[MARKED] = {};

const blog = await import("../../src/data/blogPosts.js");
const { buildLlmsTxt } = await import("../generate-llms-txt.js");
const { BLOG_SNAPSHOT_POSTS, BLOG_TRANSLATIONS } = await import("../generate-ai-snapshots.js");

const ids = (posts) => posts.map((p) => p.id);
const all = ids(blog.allBlogPosts);
assert.ok(all.includes(MARKED), "検査に使う記事が実在する");

assert.deepEqual(ids(blog.blogPosts), all.filter((id) => id !== MARKED), "一覧の元: 印の記事だけが消え、順は変わらない");
for (const lang of ["ja", "en", "zh-TW", "ko"]) {
  assert.ok(!ids(blog.getPostsForLang(lang)).includes(MARKED), `一覧（${lang}）`);
  assert.ok(!ids(blog.getFeaturedPosts(lang)).includes(MARKED), `おすすめ（${lang}）`);
  assert.ok(!ids(blog.getLatestPosts(all.length, lang)).includes(MARKED), `新着（${lang}）`);
  const home = blog.getHomeBlogPosts(lang);
  assert.ok(!ids([...home.popularPosts, ...home.newPosts]).includes(MARKED), `トップ（${lang}）`);
}
for (const id of all) {
  assert.ok(!ids(blog.getRelatedPosts(id, all.length)).includes(MARKED), `${id} の関連記事`);
  assert.ok(!ids(blog.getRelatedPostsForLang(id, "en", all.length)).includes(MARKED), `${id} の関連記事（en）`);
}

// llms.txt の記事の節は、印の記事を除いた全記事の URL が新しい順に1本ずつ
const llms = buildLlmsTxt();
const [, articles] = llms.split("\n## ブログ記事\n\n");
assert.deepEqual(
  articles.trimEnd().split("\n").map((line) => line.match(/\]\(([^)]+)\): /)?.[1]),
  all.filter((id) => id !== MARKED).map((id) => `https://www.boat-ai.jp/blog/${id}`),
  "llms.txt",
);

assert.equal(blog.getPostById(MARKED)?.id, MARKED, "記事のページは引ける（「記事が見つかりません」にしない）");
assert.ok(ids(BLOG_SNAPSHOT_POSTS).includes(MARKED), "ボット向けの HTML は作り続ける（noindex が入る）");

for (const [lang, posts] of Object.entries(BLOG_TRANSLATIONS)) {
  assert.ok(["en", "zh-TW", "ko"].includes(lang), `翻訳の言語 ${lang}`);
  assert.ok(ids(posts).includes(MARKED), `翻訳（${lang}）の HTML も作り続ける`);
}

console.log("verify-blog-search-exclusion-lists: OK");
