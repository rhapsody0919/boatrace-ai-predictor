#!/usr/bin/env node
/**
 * 組んだ束の形: CSS が1本で名が main-*.css のままであること、選手の写し（mainAssetsOf・adaptCopiedRacerHtml）が通ることを照らす。
 *
 * CSS が塊に分かれると同じ詳細度の勝敗が画面の来た順で変わる。名が main-* でなくなると写し先が取れず、
 * 毎回の配備で選手の全員を描き直す（ADR-0032 の追記は1日1回）。どちらも build は成功するので気づけない。
 *
 *   node scripts/maintenance/verify-bundle-split.js
 */
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { adaptCopiedRacerHtml, mainAssetsOf } from "../lib/racerSnapshotPlan.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const { output } = await build({ root, configFile: `${root}vite.config.js`, logLevel: "silent", build: { write: false } });

const css = output.filter((o) => o.fileName.endsWith(".css")).map((o) => o.fileName);
assert.equal(css.length, 1, `CSS は1本: ${css.join(", ")}`);

const indexHtml = String(output.find((o) => o.fileName === "index.html").source);
const mainAssets = mainAssetsOf(indexHtml);
assert.ok(mainAssets, "index.html から main の js・css が取れない");
assert.equal(mainAssets.css, `/${css[0]}`);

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

console.log("verify-bundle-split: ok");
