#!/usr/bin/env node
// 記事の描画の塊の先読み（src/pure/articlePreload.js）が、記事の URL だけで、塊と静的な依存を指す
import assert from "node:assert/strict";
import { articleChunks, articleHrefs, articlePreloadTags } from "../../src/pure/articlePreload.js";

const chunk = (fileName, extra = {}) => ({ type: "chunk", fileName, imports: [], isEntry: false, ...extra });
const bundle = {
  main: chunk("assets/main.js", { isEntry: true }),
  body: chunk("assets/ArticleBody.js", {
    facadeModuleId: "/repo/src/components/blog/ArticleBody.jsx",
    imports: ["assets/main.js", "assets/dep.js"],
  }),
  dep: chunk("assets/dep.js", { imports: ["assets/deeper.js", "assets/ArticleBody.js"] }),
  deeper: chunk("assets/deeper.js"),
  other: chunk("assets/other.js"),
  css: { type: "asset", fileName: "assets/main.css" },
};
const hrefs = ["/assets/ArticleBody.js", "/assets/dep.js", "/assets/deeper.js"];
assert.deepEqual(articleChunks(bundle), hrefs, "塊と静的な依存（入口は除く）");
assert.deepEqual(articleChunks({ main: bundle.main }), [], "塊が無い build では空");
assert.deepEqual(articlePreloadTags([]), [], "塊が無ければ何も足さない");

for (const path of ["/blog/a-b", "/blog/a-b/", "/en/blog/a", "/zh-TW/blog/a", "/ko/blog/a"])
  assert.deepEqual(articleHrefs(hrefs, path), hrefs, path);
for (const path of ["/", "/blog", "/blog/", "/en/blog", "/fr/blog/a", "/blog/a/b", "/racer/4320"])
  assert.deepEqual(articleHrefs(hrefs, path), [], path);

const [tag] = articlePreloadTags(hrefs);
assert.equal(tag.injectTo, "head-prepend", "CSS を待たない位置");
assert.ok(tag.children.includes(JSON.stringify(hrefs)), "script に塊の URL が入る");
console.log("OK 記事の描画の塊の先読み");
