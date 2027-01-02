#!/usr/bin/env node
/**
 * 会場の SSR の束が自己完結で作れて node で読めて描けること、会場の関数が束を1回だけ・応答の後に読むことを守る（docs/adr/0126）
 *
 * 束は vite の build の口で node_modules/.cache に作り、束の外への import が node の組み込みだけかを見る。DB・.env は要らない。
 * 使い方: node scripts/maintenance/verify-venue-ssr-bundle.js
 */
import assert from "node:assert/strict";
import { isBuiltin } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build, resolveConfig } from "vite";

Object.assign(process.env, { NODE_ENV: "production", TZ: "UTC", VITE_SUPABASE_URL: "http://127.0.0.1:1", VITE_SUPABASE_ANON_KEY: "dummy" });

// 束の設定は会場の入口だけで、ほかの --ssr の build には当てない（記事の HTML 化そのものは verify-prerender-articles.js が見る）
const outputOf = async (ssr) => (await resolveConfig({ logLevel: "silent", envDir: "scripts/maintenance/no-env", build: { ssr } }, "build")).build.rollupOptions.output;
assert.equal((await outputOf("src/venueSsr/entry.jsx")).entryFileNames, "venue.mjs");
assert.equal((await outputOf(true)).entryFileNames, undefined, "会場の入口でない --ssr の build の出力の名が変わる");

const out = "node_modules/.cache/verify-venue-ssr-bundle";
const built = await build({ logLevel: "silent", envDir: "scripts/maintenance/no-env", build: { ssr: "src/venueSsr/entry.jsx", outDir: out, emptyOutDir: true } });
const chunks = built.output.filter((item) => item.type === "chunk");
const files = new Set(chunks.map((chunk) => chunk.fileName));
const outside = chunks.flatMap((chunk) => [...chunk.imports, ...chunk.dynamicImports]).filter((id) => !files.has(id) && !isBuiltin(id));
assert.deepEqual([...new Set(outside)], [], "束が自己完結でない（関数に node_modules は同梱されない）");

const log = console.log;
console.log = console.warn = console.error = () => {};
globalThis.fetch = async () => new Response("[]", { status: 200 });
const { render } = await import(pathToFileURL(path.resolve(out, "venue.mjs")).href);
assert.ok((await render("/venue/12")).includes("venue-race-list-page"), "会場の画面を描けていない");
console.log = log;

const source = "api/page-html/venue/[code].js";
const { createBundleProbe } = await import(pathToFileURL(path.resolve(source)).href);
const logs = [];
let loads = 0;
const probe = createBundleProbe({ load: async () => ((loads += 1), { render() {} }), log: (line) => logs.push(JSON.parse(line)) });
await probe();
await probe();
assert.deepEqual([loads, logs.length, logs[0].venue_ssr_bundle], [1, 1, "loaded"], "束は1回だけ読む");
assert.ok(logs[0].ms >= 0 && logs[0].ms < 60_000, "読み込みの ms を出す");
const failed = [];
await createBundleProbe({ load: async () => { throw Object.assign(new Error("secret"), { code: "ERR_MODULE_NOT_FOUND" }); }, log: (line) => failed.push(line) })();
assert.ok(failed[0].includes("ERR_MODULE_NOT_FOUND") && !failed[0].includes("secret"), "失敗は種類だけを出し、投げない");

const { default: handler } = await import(pathToFileURL(path.resolve(source)).href);
const order = [];
const res = { setHeader() {}, end: () => order.push("end") };
console.log = (line) => String(line).includes("venue_ssr_bundle") && order.push("probe");
await handler({ method: "POST", url: "/api/page-html/venue/1", headers: {} }, res);
console.log = log;
assert.deepEqual(order, ["end", "probe"], "応答を返した後に読む");
console.log("OK 会場の SSR の束は自己完結で描けて、関数は応答の後に1回だけ読む");
process.exit(0);
