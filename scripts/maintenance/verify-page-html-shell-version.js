#!/usr/bin/env node
/**
 * 配備の切り替わりの直後に取れる前の版の /index.html（消えた JS を指す）を、page-html の関数と head の差し込みが返さず・CDN に残さないことを守る（2026-12-28 の障害）。
 * ビルドが外枠に配備の ID を入れ（vite.config.js）、自分の VERCEL_DEPLOYMENT_ID と違う・印が無い外枠は捨てる。DB・ネットワークは使わない。
 */
import assert from "node:assert/strict";
import viteConfig from "../../vite.config.js";
import { createPageHtmlHandler } from "../../api/_lib/pageHtml.js";
import { pageHtmlTarget } from "../../api/_lib/pageHtmlRoute.js";
import { respondWithPageHead } from "../../api/_lib/pageHeadMiddleware.js";

// ビルドの設定そのものが返すタグで外枠を作る（手元・CI の ID の無いビルドは足さない）
const plugin = viteConfig.plugins.flat().find((p) => p?.name === "shell-version");
const builtShell = (id) => {
  const saved = process.env.VERCEL_DEPLOYMENT_ID;
  if (id) process.env.VERCEL_DEPLOYMENT_ID = id;
  else delete process.env.VERCEL_DEPLOYMENT_ID;
  const tags = plugin.transformIndexHtml();
  if (saved === undefined) delete process.env.VERCEL_DEPLOYMENT_ID;
  else process.env.VERCEL_DEPLOYMENT_ID = saved;
  const metas = tags.map((t) => `<meta name="${t.attrs.name}" content="${t.attrs.content}">`).join("");
  return `<!doctype html><html lang="ja"><head><title>見本</title><script type="module" src="/assets/main-${id}.js"></script>${metas}</head><body><div id="root"></div></body></html>`;
};
assert.ok(!builtShell(undefined).includes("<meta"), "ID の無いビルドは印を足さない");

const OWN = builtShell("dpl_new");
const env = { SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon-test", PAGE_HTML_ENABLED: "1", VERCEL: "1", VERCEL_DEPLOYMENT_ID: "dpl_new" };
const NOW = Date.parse("2026-12-28T03:00:00Z");
const ok = (body) => ({ ok: true, status: 200, headers: new Headers(), text: async () => body, json: async () => JSON.parse(body) });
const fetchFor = (shell, { dataFails = false } = {}) => async (url) => {
  if (String(url).endsWith("/index.html")) return ok(shell);
  if (String(url).includes("/api/page-head/")) return ok(JSON.stringify({ v: 1, kind: "venue", title: "会場", description: "説明", canonical: "https://www.boat-ai.jp/venue/5", jsonLd: [] }));
  return dataFails ? { ok: false, status: 500 } : ok("[]");
};

async function call(kind, shell, { callEnv = env, dataFails } = {}) {
  const url = { top: "/api/page-html/top", today: "/api/page-html/today", venue: "/venue/5" }[kind];
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
  await createPageHtmlHandler(kind, { fetchImpl: fetchFor(shell, { dataFails }), env: callEnv, now: () => NOW, log: () => {} })({ method: "GET", url, headers: { host: "www.boat-ai.jp" } }, res);
  return res;
}

const PAGES = { top: "/", today: "/today", venue: "/venue/5" };
const STALE = [builtShell("dpl_old"), builtShell(undefined), "<!doctype html><title>Login</title>"];
for (const [kind, path] of Object.entries(PAGES)) {
  for (const shell of STALE) {
    // 成功の道・材料が取れない道・止めている道・自分の ID が読めない、のどれでも返さない
    for (const opts of [{}, { dataFails: true }, { callEnv: { ...env, PAGE_HTML_ENABLED: "0" } }, { callEnv: { ...env, VERCEL_DEPLOYMENT_ID: "" } }]) {
      const r = await call(kind, shell, opts);
      assert.equal(r.statusCode, 302, `${kind}: 版の違う外枠は返さない`);
      assert.equal(r.headers.location, `${path}?shell=static`);
      assert.equal(r.headers["vercel-cdn-cache-control"], "no-store", "CDN に残さない");
      assert.ok(!r.body);
    }
  }
  const good = await call(kind, OWN);
  assert.equal(good.statusCode, 200);
  assert.match(good.body, /main-dpl_new\.js/);
  assert.match(good.headers["cache-control"], /s-maxage=900/, `${kind}: 版が合えば今までどおり CDN に置く`);
  // 戻り先は関数へ rewrite しない（戻り続けない）
  const routeEnv = { PAGE_HTML_ENABLED: "1", PAGE_HTML_KINDS: "top,today,venue" };
  assert.equal(pageHtmlTarget({ method: "GET", pathname: path, search: "?shell=static" }, routeEnv), null);
  assert.notEqual(pageHtmlTarget({ method: "GET", pathname: path, search: "" }, routeEnv), null);
}

// head の差し込み（middleware）: 版の違う外枠は使わず素通り（静的な index.html が出る）
const head = (shell) =>
  respondWithPageHead(new Request("https://www.boat-ai.jp/ai-prediction"), {
    env: { ...env, PAGE_HEAD_KINDS: "aiPrediction" }, fetchImpl: fetchFor(shell), log: () => {}, waitUntil: () => {},
  });
for (const shell of STALE) assert.equal(await head(shell), undefined, "head: 版の違う外枠は返さない");
assert.match(await (await head(OWN)).text(), /main-dpl_new\.js/);
console.log("verify-page-html-shell-version: OK");
