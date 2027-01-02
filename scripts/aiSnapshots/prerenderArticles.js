/**
 * 記事を build の時に HTML にして dist/blog/<id>/index.html へ書く（docs/adr/0125）。
 *
 * PRERENDER_ARTICLES が未設定なら何もしない（dist は変わらない）。記事の id（, 区切り）か all で作る。
 * 1本の失敗では止めない（ファイルを書かないので SPA の外枠が返る）。all で0本は失敗にする。
 * 使い方: vite build の後に PRERENDER_ARTICLES=<id> node scripts/aiSnapshots/prerenderArticles.js
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { articleHead } from "./articleHead.js";

const ROOT_TAG = '<div id="root"></div>';
// <head> の無い描画では、React は上へ上げる要素を出力の頭に並べる
const HOISTED = /^(?:<(?:meta|link)\b[^>]*>|<title>[^<]*<\/title>)*/;

/** 作る記事の id。指定が無ければ空 */
export function prerenderIds(value, allIds) {
  const text = (value ?? "").trim();
  if (text === "all") return allIds;
  return text.split(",").map((id) => id.trim()).filter(Boolean);
}

/** 外枠に head と本文を入れる。本文の箱が無い（読み込み中・失敗の画面）・外枠に #root が無い時は throw */
export function articlePage(template, id, rendered, options) {
  const hoisted = rendered.match(HOISTED)[0];
  const body = rendered.slice(hoisted.length);
  if (!body.includes('class="blog-post-content"')) throw new Error("描いた HTML に本文の箱が無い");
  if (!template.includes(ROOT_TAG)) throw new Error("外枠に空の #root が無い");
  const shell = articleHead(template, hoisted, rendered, options);
  return shell.replace(ROOT_TAG, () => `<div id="root" data-prerender="/blog/${id}">${body}</div>`);
}

/** 画面が相対の URL で取る物（図の JSON）を public から返す fetch にして、run を実行する */
async function withPublicFetch(publicDir, run) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (typeof url !== "string" || !url.startsWith("/") || url.includes("..")) return original(url, init);
    try {
      return new Response(await readFile(path.join(publicDir, url)));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      return new Response(null, { status: 404 });
    }
  };
  try {
    return await run();
  } finally {
    globalThis.fetch = original;
  }
}

async function buildEntry(ssrDir) {
  const { build } = await import("vite");
  await build({ logLevel: "warn", build: { ssr: "src/entry-prerender.jsx", outDir: ssrDir, emptyOutDir: true } });
  return import(pathToFileURL(path.resolve(ssrDir, "entry-prerender.js")).href);
}

async function writePage(distDir, id, page) {
  await mkdir(path.join(distDir, "blog", id), { recursive: true });
  await writeFile(path.join(distDir, "blog", id, "index.html"), page);
}

/**
 * savePage は書き先を、template は外枠を替える時に渡す（検査はファイルを書かず、配られた外枠を使う）
 * @returns {Promise<{ written: string[], failed: { id: string, message: string }[] }>}
 */
export async function prerenderArticles({ value, distDir = "dist", publicDir = "public", ssrDir = "dist-ssr", savePage = writePage, template }) {
  const result = { written: [], failed: [] };
  if (prerenderIds(value, ["all"]).length === 0) return result;

  const { articleIds, isNoindex, renderArticle } = await buildEntry(ssrDir);
  const shell = template ?? (await readFile(path.join(distDir, "index.html"), "utf8"));
  await withPublicFetch(publicDir, async () => {
    // 材料の置き場が1つなので1本ずつ描く
    for (const id of prerenderIds(value, articleIds)) {
      try {
        if (!articleIds.includes(id)) throw new Error("一覧に無い記事");
        const content = await readFile(path.join(publicDir, "blog", `${id}.md`), "utf8");
        const page = articlePage(shell, id, await renderArticle({ id, content }), { noindex: isNoindex(id) });
        await savePage(distDir, id, page);
        result.written.push(id);
      } catch (error) {
        console.error(`記事を HTML にできない（SPA のまま配る）: ${id}`, error);
        result.failed.push({ id, message: error.message });
      }
    }
  });
  if (value.trim() === "all" && result.written.length === 0) throw new Error("全記事を指定して1本も HTML にできない");
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { written, failed } = await prerenderArticles({ value: process.env.PRERENDER_ARTICLES });
  console.log(`記事の HTML: ${written.length} 本、失敗 ${failed.length} 本`);
}
