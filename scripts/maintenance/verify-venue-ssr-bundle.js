#!/usr/bin/env node
/**
 * 会場の SSR の束が自己完結で作れて node で読めて描けること、会場の関数が束を1回だけ・応答の後に読むことを守る（docs/adr/0126）
 *
 * 束は作業場所の外の一時の置き場に作り、そこから読む（node_modules に頼っていれば落ちる）。DB・.env は要らない。
 * 使い方: node scripts/maintenance/verify-venue-ssr-bundle.js
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { resolveConfig } from "vite";

// 束の設定は会場の入口だけ。記事の --ssr の build（prerenderArticles.js）の出力の名は変えない
const outputOf = async (ssr) => (await resolveConfig({ logLevel: "silent", envDir: "scripts/maintenance/no-env", build: { ssr } }, "build")).build.rollupOptions.output;
assert.equal((await outputOf("src/venueSsr/entry.jsx")).entryFileNames, "venue.mjs");
assert.equal((await outputOf("src/entry-prerender.jsx")).entryFileNames, undefined, "記事の束の名が変わる");

const out = mkdtempSync(path.join(tmpdir(), "venue-ssr-"));
const env = { ...process.env, NODE_ENV: "production", VITE_SUPABASE_URL: "http://127.0.0.1:1", VITE_SUPABASE_ANON_KEY: "dummy" };
try {
  // package.json の build と同じ指定（置き場だけ一時の物にする）。指定がずれたら先に落とす
  const command = "vite build --ssr src/venueSsr/entry.jsx --outDir ";
  assert.ok(JSON.parse(readFileSync("package.json", "utf8")).scripts.build.includes(`${command}ssr/dist`), "build に束を作る段が無い");
  execFileSync("npx", [...command.trim().split(" "), out, "--logLevel", "error"], { env, stdio: ["ignore", "ignore", "pipe"] });
  const child = `
    globalThis.fetch = async () => new Response("[]", { status: 200 });
    console.log = console.warn = console.error = () => {};
    const { render } = await import(${JSON.stringify(pathToFileURL(path.join(out, "venue.mjs")).href)});
    process.stdout.write(await render("/venue/12"));
    process.exit(0);`;
  const html = execFileSync(process.execPath, ["--input-type=module", "-e", child], { cwd: out, env: { ...env, TZ: "UTC" }, encoding: "utf8", maxBuffer: 1 << 24 });
  assert.ok(html.includes("venue-race-list-page"), "会場の画面を描けていない");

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
  const log = console.log;
  console.log = (line) => String(line).includes("venue_ssr_bundle") && order.push("probe");
  await handler({ method: "POST", url: "/api/page-html/venue/1", headers: {} }, res);
  console.log = log;
  assert.deepEqual(order, ["end", "probe"], "応答を返した後に読む");
  console.log("OK 会場の SSR の束は自己完結で描けて、関数は応答の後に1回だけ読む");
} finally {
  rmSync(out, { recursive: true, force: true });
}
