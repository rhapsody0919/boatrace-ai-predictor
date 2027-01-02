#!/usr/bin/env node
/**
 * ssr-check.js --json の出力を受けて、今の生の HTML にあって SSR の HTML に無い文・リンク・title・description・canonical・h1 を出す。
 * 使い方: node scripts/maintenance/ssr-check-raw.js 出力.json [--recording e2e/recordings | --no-recording] [--raw 保存した生の.html]
 * 録画は npm run e2e:recording:fetch で取る。/ ・/today ・/venue/N の生の HTML は関数の本体で作り、ほかのページは --raw で渡す。
 * ssr-check.js の --at には録画の時刻を渡す（そろえないと日付の違いが並ぶ）。
 */
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { createRecordedData, missingFrom } from "../lib/ssrCheckRaw.js";

/** 今の生の HTML を関数の本体で作る。作れないページは [] */
async function currentRawHtml(url, data) {
  const venue = /^\/venue\/(\d+)$/.exec(url)?.[1];
  const kind = venue ? "venue" : { "/": "top", "/today": "today" }[url];
  if (!kind) return [];
  const { respondPageHtml } = await import("../../api/_lib/pageHtml.js");
  const { createVenueHeadHandler } = await import("../../api/_lib/pageHeadApi.js");
  const { internalApiHeaders } = await import("../../api/_lib/internalApiHeaders.js");
  const { respondBotPage, createSeriesSource, getLocaleT } = await import("../../api/_lib/botPage.js");
  const env = { VITE_SUPABASE_URL: data.origin, VITE_SUPABASE_ANON_KEY: "dummy", PAGE_HTML_ENABLED: "1" };
  // 録画に本日のレースが無ければ関数は生の HTML を作れない
  const todayJson = async () => (await data.recorded("http://localhost:0/api/races/today"))?.json();
  const head = async (apiPath) => {
    const res = { setHeader() {}, end(body) { this.body = body; } };
    await createVenueHeadHandler({ getTodayJson: todayJson, log: () => {} })({ method: "GET", url: apiPath, headers: { host: "localhost", ...internalApiHeaders("ssr-check", {}) } }, res);
    return new Response(res.body, { status: res.statusCode });
  };
  const fetchImpl = async (target, init) => {
    const { pathname } = new URL(target);
    if (pathname === "/index.html") return new Response(await readFile("index.html", "utf8"));
    return pathname.startsWith("/api/page-head/") ? head(pathname) : data.fetch(target, init);
  };
  const out = [];
  const request = { kind, venueCode: Number(venue), origin: "http://localhost:0", nowMs: data.now };
  out.push({ source: "page-html", ...(await respondPageHtml(request, { fetchImpl, env, log: () => {} })) });
  if (kind !== "today") {
    const deps = { getTodayJson: todayJson, getSeriesRows: createSeriesSource({ fetchImpl, env, now: () => data.now }), now: () => data.now, getT: getLocaleT };
    out.push({ source: "bot-page", ...(await respondBotPage({ page: kind, method: "GET", url, headers: { host: "localhost" } }, deps)) });
  }
  return out.map(({ source, status, body }) => ({ source, html: status === 200 ? body : null, status }));
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { recording: { type: "string", default: "e2e/recordings" }, "no-recording": { type: "boolean" }, raw: { type: "string" } },
});
if (positionals.length !== 1) throw new Error("ssr-check.js --json で書いたファイルを1つ渡す");

const pages = JSON.parse(await readFile(positionals[0], "utf8"));
const data = await createRecordedData(values["no-recording"] ? null : values.recording);
const out = console.log;
// 関数のログで結果が埋まらないようにする
console.log = console.info = console.warn = console.error = () => {};
for (const { url, html } of pages) {
  const raws = values.raw ? [{ source: values.raw, html: await readFile(values.raw, "utf8") }] : await currentRawHtml(url, data);
  out(`\n=== ${url}`);
  if (raws.length === 0) out("生の HTML を自動で作れないページ（--raw で渡す）");
  for (const raw of raws) {
    const missing = raw.html ? missingFrom(raw.html, html) : null;
    out(`${raw.source} にあって SSR に無い物: ${missing ? missing.length : `生の HTML を作れない（${raw.status}）`}`);
    for (const m of missing ?? []) out(`  - ${m.kind}: ${m.value}`);
  }
}
out(`\n録画に無い読み（空で返した）: ${[...data.misses].join(" ") || "なし"}`);
process.exit(0);
