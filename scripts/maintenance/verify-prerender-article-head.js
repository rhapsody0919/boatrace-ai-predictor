#!/usr/bin/env node
/**
 * build の時の記事の HTML の head が、画面が出す title・description・canonical・OGP・robots と同じ値を1つずつ持つことを守る
 *
 * 描いた出力の形の見本を articlePage に渡して確かめる（束は作らない。本物の描画は verify-prerender-articles.js）。
 * DB・.env は要らない。使い方: node scripts/maintenance/verify-prerender-article-head.js
 */
import { readFileSync } from "node:fs";
import { articlePage } from "../aiSnapshots/prerenderArticles.js";

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
  if (!ok) failed += 1;
};
const shell = readFileSync("index.html", "utf8");
const url = "https://www.boat-ai.jp/blog/x";
const posting = { "@type": "BlogPosting", image: "https://www.boat-ai.jp/x.png?a=1&b=2", keywords: '展示, "ST"' };
const head = `<meta name="description" content="説明 &amp; $&amp;"/><link rel="canonical" href="${url}"/><title>題 $1 | 龍神レーダー</title>`;
const ld = (data) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
const rendered = `${head}${ld({ "@type": "FAQPage" })}${ld(posting)}<article class="blog-post-content">本文</article>`;

const page = articlePage(shell, "x", rendered, { noindex: false });
const all = (pattern) => [...page.split("<body")[0].matchAll(pattern)].map((m) => m[1]);
const meta = (key) => all(new RegExp(`<meta\\s+(?:name|property)="${key}"\\s+content="([^"]*)"`, "g")).join("|");
check("title は描いた1本だけ", all(/<title>([^<]*)<\/title>/g).join("|") === "題 $1 | 龍神レーダー", all(/<title>([^<]*)<\/title>/g).join("|"));
check("description と canonical が1本ずつ", meta("description") === "説明 &amp; $&amp;" && all(/<link rel="canonical" href="([^"]*)"/g).join("|") === url);
for (const key of ["og:title", "twitter:title"]) check(`${key} はサイト名の無い題`, meta(key) === "題 $1", meta(key));
for (const key of ["og:description", "twitter:description"]) check(`${key} は description と同じ`, meta(key) === "説明 &amp; $&amp;", meta(key));
for (const key of ["og:image", "twitter:image"]) check(`${key} は記事の画像`, meta(key) === "https://www.boat-ai.jp/x.png?a=1&amp;b=2", meta(key));
check("keywords は記事のタグ", meta("keywords") === "展示, &quot;ST&quot;", meta("keywords"));
check("og:url は canonical と同じ", meta("og:url") === url, meta("og:url"));
check("受け渡しの印を付けない", !page.includes("data-page-head"));
check("本文は #root の中で、head の要素は残さない", page.includes('<div id="root" data-prerender="/blog/x"><script') && !page.split("<body")[1].includes("<title>"));
check("検索に出す記事は robots を変えない", meta("robots").startsWith("index, follow"), meta("robots"));
const excluded = articlePage(shell, "x", rendered, { noindex: true });
check("検索から外した記事は noindex", /name="robots"\s+content="noindex, follow"/.test(excluded));
const throws = (template, html) => {
  try {
    articlePage(template, "x", html, { noindex: false });
    return false;
  } catch {
    return true;
  }
};
check("title の無い出力・meta の欠けた外枠は書かない", throws(shell, rendered.replace(/<title>.*?<\/title>/, "")) && throws(shell.replace('property="og:image"', 'property="x"'), rendered));
process.exit(failed ? 1 : 0);
