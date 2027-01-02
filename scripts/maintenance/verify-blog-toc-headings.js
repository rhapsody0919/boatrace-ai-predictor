/**
 * 記事の目次が本文の Markdown から作られ、描いた見出し（h2・h3）と段・字・id が同じで、描画の前の HTML に入ることを守る。
 *
 * 目次を描いた後の DOM から集めると、サーバーで描く HTML に目次が入らず、後から足されて本文が下がる（約90px）。
 * 照らす相手は「目次のプラグインを通さない描画の DOM から h2・h3 を集めた物」（直す前の目次の作り方）。
 *
 * 使い方: node scripts/maintenance/verify-blog-toc-headings.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import { JSDOM } from "jsdom";
import { blogRehypePlugins, blogRemarkPlugins } from "../../src/utils/blogMarkdownSanitize.js";
import { stripBlogLeadingH1 } from "../../src/utils/blogLeadingH1.js";
import { plainArticle } from "../../src/pure/articleHeadings.js";
import { renderBlogPost } from "./verifyData/blog-post-page.js";

// .jsx を Node で読む仕掛けは、頁の描画の道具が最初の描画で入れる。その後で本文の描画を import する
await (await renderBlogPost("# 題\n")).unmount();
const { default: renderArticleBody } = await import("../../src/components/blog/ArticleBody.jsx");

const dom = new JSDOM("");
const headingsInHtml = (html) => {
  const box = dom.window.document.createElement("div");
  box.innerHTML = html;
  return [...box.querySelectorAll("h2, h3")].map((el) => ({
    level: el.tagName === "H2" ? 2 : 3,
    text: el.textContent,
    id: el.id,
  }));
};
const levelAndText = (list) => list.map(({ level, text }) => [level, text]);

/** 本文を描き、目次と「描いた HTML の見出し」と「直す前の作り方の目次」を返す */
const read = (markdown) => {
  const { element, headings } = renderArticleBody({ content: markdown, charts: new Map(), chartLang: "ja", imageDimensions: {} });
  const plainRender = renderToStaticMarkup(
    createElement(ReactMarkdown, { remarkPlugins: blogRemarkPlugins, rehypePlugins: blogRehypePlugins }, stripBlogLeadingH1(markdown)),
  );
  const before = headingsInHtml(plainRender).map((h, i) => ({ ...h, id: `toc-heading-${i}` }));
  return { headings, drawn: headingsInHtml(renderToStaticMarkup(element)), before };
};

// 図の部品は図のデータが無いと console.error を出す（ここでは図の中身を見ない）
const realError = console.error;
console.error = (first, ...rest) => {
  if (!String(first?.message ?? first).startsWith("図のデータが無い")) realError(first, ...rest);
};

test("全記事（翻訳を含む）で、目次が描いた見出しと段・字・id とも同じ", () => {
  const dir = new URL("../../public/blog/", import.meta.url);
  const files = readdirSync(dir).filter((name) => name.endsWith(".md"));
  assert.ok(files.length > 0);
  let total = 0;
  for (const name of files) {
    const { headings, drawn, before } = read(readFileSync(new URL(name, dir), "utf8"));
    assert.deepEqual(headings, before, `${name}: 直す前の目次と違う`);
    assert.deepEqual(drawn, headings, `${name}: 描いた見出しの id と違う`);
    total += headings.length;
  }
  assert.ok(total > 0);
  console.log(`全 ${files.length} 記事・${total} 見出しを照合`);
});

test("強調・リンク・コード・絵文字・同じ題・コードブロックの # ・HTML の混じり・脚注", () => {
  const markdown = [
    "# 題",
    "## **強調**と[リンク](/blog)と`コード` 🚤",
    "## 同じ題",
    "## 同じ題",
    "```",
    "## コードの中",
    "```",
    "    ## 字下げのコード",
    "<!-- ## 注釈の中 -->",
    "<h3>生の <em>HTML</em></h3>",
    "",
    "> ### 引用の中",
    "",
    "下線の形",
    "---",
    "## 画像 ![代替の字](/images/blog/a.png) の後",
    "#### 4段目は入れない",
    "脚注[^1]",
    "",
    "[^1]: 注の文",
  ].join("\n");
  const { headings, drawn, before } = read(markdown);
  assert.deepEqual(levelAndText(headings), [
    [2, "強調とリンクとコード 🚤"],
    [2, "同じ題"],
    [2, "同じ題"],
    [3, "生の HTML"],
    [3, "引用の中"],
    [2, "下線の形"],
    [2, "画像  の後"],
    [2, "Footnotes"],
  ]);
  assert.equal(new Set(headings.map((h) => h.id)).size, headings.length, "id が重なる");
  assert.deepEqual(headings, before);
  assert.deepEqual(drawn, headings);
});

test("目次の字は、本文の描画の読み方と許可リストを通った後の字", () => {
  const { headings, drawn } = read(
    [
      "<h2>許可しない<script>alert(1)</script>物</h2>",
      "",
      "## これは、**「強調」**の話",
      "",
      "| 表 |",
      "| -- |",
      "| 値 |",
      "",
      "## ~~消した~~題",
    ].join("\n"),
  );
  assert.deepEqual(levelAndText(headings), [
    [2, "許可しない物"],
    [2, "これは、「強調」の話"],
    [2, "消した題"],
  ]);
  assert.deepEqual(drawn, headings);
});

test("描画の塊が取れない時の目次は、素の文字の見出しと同じ", () => {
  const { blocks, headings } = plainArticle("## **強調**の題\n\n本文\n### 小さい題\n");
  assert.deepEqual(headings, [
    { level: 2, text: "**強調**の題", id: "toc-heading-0" },
    { level: 3, text: "小さい題", id: "toc-heading-1" },
  ]);
  assert.deepEqual(blocks.filter((b) => b.id).map((b) => b.id), headings.map((h) => h.id));
});

test("記事の頁の目次のリンクは、本文の見出しを指す", async () => {
  const view = await renderBlogPost("# 題\n\n## 一つ目\n\n本文\n\n### 二つ目\n");
  const inArticle = [...view.article.querySelectorAll("h2, h3")].map((h) => [`#${h.id}`, h.textContent]);
  const page = view.article.closest(".blog-post-layout");
  for (const toc of [".toc-list", ".blog-post-side-toc-nav"]) {
    const links = [...page.querySelectorAll(`${toc} a`)].map((a) => [a.getAttribute("href"), a.textContent]);
    assert.deepEqual(links, inArticle, toc);
  }
  assert.equal(inArticle.length, 2);
  await view.unmount();
});
