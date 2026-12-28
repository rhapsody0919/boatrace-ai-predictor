/**
 * 検索から外す印（src/config/blogSearchExclusions.js）を付けた記事は、sitemap に出ず、記事のページが noindex（meta と応答のヘッダ）と代わりのページの案内を出し、印の無い記事は今と変わらないこと。
 * 表の中身（記事の本文が実在する・送り先が実在して外した記事でない）も確かめる。DB・ネットには繋がず、時計にも依らない。
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { BLOG_SEARCH_EXCLUSIONS } from "../../src/config/blogSearchExclusions.js";
import { getBlogPosts } from "../lib/sitemapBlogPages.js";
import middleware from "../../middleware.js";
import { renderPage } from "./verifyData/jsx-page-render.js";
import { quietly } from "./verifyData/jsx-page-stubs.js";

const mdExists = (id) => existsSync(new URL(`../../public/blog/${id}.md`, import.meta.url));

// 表の実物（中身の確かめ用）。この下の場面は、実在の表に検査用の印を足して本物の関数を呼ぶ
const REAL = Object.entries({ ...BLOG_SEARCH_EXCLUSIONS });

test("表の印: 本文が実在し、送り先は実在する会場・ページ・外していない記事で、呼び名がある", () => {
  for (const [id, mark] of REAL) {
    assert.ok(mdExists(id), `${id}: public/blog/${id}.md が無い`);
    if (!mark.seeInstead) continue;
    const { path, label } = mark.seeInstead;
    assert.ok(typeof label === "string" && label !== "", `${id}: 送り先の呼び名が無い`);
    const blog = path.match(/^\/blog\/([a-z0-9-]+)$/);
    if (blog) {
      assert.ok(mdExists(blog[1]), `${id}: 送り先の記事 ${path} が無い`);
      assert.ok(!Object.hasOwn(BLOG_SEARCH_EXCLUSIONS, blog[1]), `${id}: 送り先 ${path} も外している`);
    } else {
      assert.match(path, /^\/(venue\/([1-9]|1\d|2[0-4])|accuracy|winning-technique)$/, `${id}: 送り先 ${path}`);
    }
  }
});

const MARKED = "monthly-report-202603";
const UNMARKED = "monthly-report-202602";
const sitemapLocs = () => getBlogPosts(() => null).map((p) => p.loc);

async function withMarks(marks, fn) {
  const saved = { ...BLOG_SEARCH_EXCLUSIONS };
  const clear = () => Object.keys(BLOG_SEARCH_EXCLUSIONS).forEach((k) => delete BLOG_SEARCH_EXCLUSIONS[k]);
  clear();
  Object.assign(BLOG_SEARCH_EXCLUSIONS, marks);
  try {
    return await fn();
  } finally {
    clear();
    Object.assign(BLOG_SEARCH_EXCLUSIONS, saved);
  }
}

test("sitemap: 印の付いた記事だけが消え、ほかの行は変わらない", async () => {
  const before = await withMarks({}, sitemapLocs);
  const after = await withMarks({ [MARKED]: {} }, sitemapLocs);
  assert.ok(before.includes(`/blog/${MARKED}`));
  assert.deepEqual(after, before.filter((loc) => loc !== `/blog/${MARKED}`));
});

const BOT_UA = "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)";
const HUMAN_UA = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const robotsOf = async (path, ua = HUMAN_UA) => {
  const res = await middleware(new Request(`https://www.boat-ai.jp${path}`, { headers: { "user-agent": ua } }));
  return res?.headers.get("x-robots-tag") ?? null;
};

test("生の応答: 印の付いた記事は Googlebot にもボットにも X-Robots-Tag: noindex が付く", async () => {
  await withMarks({ [MARKED]: {} }, async () => {
    for (const path of [`/blog/${MARKED}`, `/blog/${MARKED}/`, `/blog/${MARKED}.md`]) {
      assert.equal(await robotsOf(path), "noindex", path);
    }
    assert.equal(await robotsOf(`/blog/${MARKED}`, BOT_UA), "noindex", "ボットの rewrite");
    for (const path of ["/blog", `/blog/${UNMARKED}`, `/blog/${MARKED}-2`, "/blog/constructor"]) {
      assert.equal(await robotsOf(path), null, path);
      assert.equal(await robotsOf(path, BOT_UA), null, `ボット ${path}`);
    }
  });
});

const POST = {
  title: "検査用の記事",
  description: "検査用の説明",
  date: "2026-01-01",
  category: "検査",
  tags: ["検査"],
  readTime: "1分",
};
const POSTS = ["verify-marked", "verify-record", "verify-plain"].map((id) => ({ ...POST, id }));

async function pageOf(id) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("本文", { status: 200 });
  try {
    const view = await renderPage("pages/BlogPost.jsx", {
      path: `/blog/${id}`,
      route: "/blog/:id",
      posts: POSTS,
      head: '<meta name="robots" content="index, follow">',
    });
    await quietly(() => view.settle());
    const notice = view.container.querySelector(".blog-post-see-instead");
    const result = {
      robots: view.document.querySelector('meta[name="robots"]').getAttribute("content"),
      notice: notice?.textContent ?? null,
      href: notice?.querySelector("a")?.getAttribute("href") ?? null,
      tapPadding: notice?.querySelector("a")?.style.padding ?? null,
      canonical: view.document.querySelector('link[rel="canonical"]')?.getAttribute("href"),
    };
    await view.unmount();
    return result;
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("記事のページ: 印があれば noindex と案内（canonical は自分自身のまま）、無ければどちらも出さない", async () => {
  const marks = {
    "verify-marked": { seeInstead: { path: "/venue/9", label: "津の会場ページ" } },
    "verify-record": { oldModel: true },
  };
  await withMarks(marks, async () => {
    const marked = await pageOf("verify-marked");
    assert.equal(marked.robots, "noindex, follow");
    assert.equal(marked.notice, "この記事は更新を終了しました。いまの情報は「津の会場ページ」をご覧ください。");
    assert.equal(marked.href, "/venue/9");
    // この枠で唯一の行き先なので、スマホで押せる高さ（約44px）を上下の余白で取る
    assert.equal(marked.tapPadding, "0.8rem 0px");
    assert.equal(marked.canonical, "https://www.boat-ai.jp/blog/verify-marked");
    const record = await pageOf("verify-record");
    assert.equal(record.notice, "この記事の数字は旧モデルの実績です。更新は終了しました。");
    assert.equal(record.href, null);
    const plain = await pageOf("verify-plain");
    assert.ok(!plain.robots.includes("noindex"), plain.robots);
    assert.equal(plain.notice, null);
  });
});
