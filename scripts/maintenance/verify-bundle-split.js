#!/usr/bin/env node
/**
 * 組んだ束の形: 入口の JS に分けた画面と ja 以外の訳が無いこと、CSS が1本で名が main-*.css のままであること、選手の写し（mainAssetsOf・adaptCopiedRacerHtml）が通ることを照らす。
 *
 * 分けた画面をどこかが直に import すると、黙って入口の束に戻り全員の表示が遅くなる。CSS が塊に分かれると同じ詳細度の勝敗が画面の来た順で変わる。名が main-* でなくなると写し先が取れず、
 * 毎回の配備で選手の全員を描き直す（ADR-0032 の追記は1日1回）。どちらも build は成功するので気づけない。
 *
 *   node scripts/maintenance/verify-bundle-split.js
 */
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { articleChunks, PAGE_TARGETS, pageHrefs, pageTable } from "../../src/pure/articlePreload.js";
import { localeChunks, preloadHref } from "../../src/pure/localePreload.js";
import { adaptCopiedRacerHtml, mainAssetsOf } from "../lib/racerSnapshotPlan.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const { output } = await build({ root, logLevel: "silent", build: { write: false } });

// 入口の JS は1本（段を増やさない）で、分けた画面と ja 以外の訳を含まない
const entry = output.find((o) => o.type === "chunk" && o.isEntry);
assert.deepEqual(entry.imports, [], "入口が別の塊を静的に読む");
const SPLIT = [
  "pages/WinningTechniqueAnalysis",
  "pages/ThinkingAssistPage",
  "pages/MyDashboard",
  "pages/Holmes",
  "pages/Poirot",
  "pages/admin/",
  "pages/EnglishVenueGuide",
  "pages/ZhTwVenueGuide",
  "pages/KoVenueGuide",
  "locales/en/",
  "locales/zh-TW/",
  "locales/ko/",
  "components/blog/ArticleBody",
  "node_modules/react-markdown",
  "node_modules/micromark",
  "node_modules/parse5",
  ...PAGE_TARGETS.map(([, name]) => `pages/${name}.`),
];
// CSS は1本にするので入口に残る。見るのは JS と訳
const inEntry = Object.keys(entry.modules).filter((id) => !id.endsWith(".css") && SPLIT.some((part) => id.includes(`/${part}`)));
assert.deepEqual(inEntry, [], "分けたはずの物が入口の束にある");
for (const part of SPLIT)
  assert.ok(
    output.some((o) => o.type === "chunk" && Object.keys(o.modules).some((id) => id.includes(`/${part}`))),
    `塊が見つからない: ${part}`,
  );

// framer-motion は CSS の動きに替えて束から外した。どの塊にも戻さない（本体の JS が br で約40KB 増える）
const motion = output.flatMap((o) => Object.keys(o.modules ?? {})).filter((id) => id.includes("/node_modules/framer-motion/"));
assert.deepEqual(motion, [], "framer-motion が束に戻った");

const css = output.filter((o) => o.fileName.endsWith(".css")).map((o) => o.fileName);
assert.equal(css.length, 1, `CSS は1本: ${css.join(", ")}`);

const indexHtml = String(output.find((o) => o.fileName === "index.html").source);
const mainAssets = mainAssetsOf(indexHtml);
assert.ok(mainAssets, "index.html から main の js・css が取れない");
assert.equal(mainAssets.css, `/${css[0]}`);

// /en/ 等で先に取る訳の塊: このビルドの束から拾い、head の script に入っている。実際に head で効くかは e2e/code-split-locales
const chunks = localeChunks(Object.fromEntries(output.map((o) => [o.fileName, o])));
for (const lng of ["en", "zh-TW", "ko"]) {
  const chunk = output.find((o) => o.type === "chunk" && o.facadeModuleId?.endsWith(`/locales/${lng}/common.json`));
  assert.equal(preloadHref(chunks, `/${lng}/venues`), `/${chunk.fileName}`, `${lng} の訳の塊を先読みしない`);
  assert.ok(indexHtml.includes(`/${chunk.fileName}`), `${lng} の訳の塊が index.html の script に無い`);
}
for (const path of ["/", "/racer/4320", "/fr/venues", "/constructor/x"]) assert.equal(preloadHref(chunks, path), undefined, path);

// 記事の先読みは、描画の塊を指して head の script に入っている。実際に本体より先に頼むかは e2e/blog-body-chunk
const articleHrefs = articleChunks(Object.fromEntries(output.map((o) => [o.fileName, o])));
const body = output.find((o) => `/${o.fileName}` === articleHrefs[0]);
assert.ok(Object.keys(body?.modules ?? {}).some((id) => id.includes("/components/blog/ArticleBody")), "記事の描画の塊を先読みしない");
for (const href of articleHrefs) assert.ok(indexHtml.includes(href), `${href} が index.html の script に無い`);

// 分けた画面の先読みは、全部の画面の塊を指して head の script に入っている
const table = pageTable(Object.fromEntries(output.map((o) => [o.fileName, o])));
for (const [path, name] of PAGE_TARGETS) {
  const [first, ...rest] = pageHrefs(table, path.replace("(/(en|zh-TW|ko))?", ""));
  const chunk = output.find((o) => `/${o.fileName}` === first);
  assert.ok(Object.keys(chunk?.modules ?? {}).some((id) => id.includes(`/pages/${name}.`)), `${name} の塊を先読みしない`);
  for (const href of [first, ...rest]) assert.ok(indexHtml.includes(href), `${href} が index.html の script に無い`);
}
for (const path of ["/", "/today", "/racer/4320", "/race/2026-01-01-01-01", "/races/2026-01-01", "/blog/a"])
  assert.deepEqual(pageHrefs(table, path), [], path);

// 前のビルドで描いた選手ページ（main の hash だけが違う）を、このビルドに写せる
const previous = indexHtml
  .replace(/\/assets\/main-[A-Za-z0-9_-]+\.(js|css)/g, "/assets/main-OLD.$1")
  .replace(
    "</body>",
    '<div data-snapshot-ready="true" data-snapshot-motor="done"><section data-snapshot-history="done"></section></div></body>',
  )
  .replace(/集計中|読み込み中/g, "");
const built = new Set([
  ...output.map((o) => `/${o.fileName}`),
  ...readdirSync(`${root}public`, { recursive: true }).map((p) => `/${p}`),
]);
const copied = adaptCopiedRacerHtml(previous, { mainAssets, distHas: (p) => built.has(p) });
assert.ok(copied.ok, copied.reason);
assert.ok(!copied.html.includes("main-OLD"), "前のビルドの名が残る");

console.log(`verify-bundle-split: ok（入口の JS ${Math.round(entry.code.length / 10000)}万字・塊 ${output.filter((o) => o.type === "chunk").length - 1}本）`);
