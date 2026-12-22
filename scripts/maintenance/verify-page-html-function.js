#!/usr/bin/env node
/**
 * /api/page-html の関数（api/_lib/pageHtml.js）を、(req, res) の入口ごと直に呼んで守る（配線しない段2b）。
 * 成功は 200＋本文入りの HTML・s-maxage は 900秒以下で JST 0時を越えない・札つき。失敗はどれも 200＋今の外枠＋no-store（503 にしない）、
 * 外枠が取れないときだけ /index.html へ 302、会場コードの誤り 404・GET/HEAD 以外 405。head は会場が page-head の API、トップ・/today は純関数（topPageHead・todayPageHead）で差す。
 * DB・ネットワークは使わない（fetch を差し替える。本物の index.html を外枠に使う）。
 */
import assert from "node:assert/strict";
import { createPageHtmlHandler, jstDateOf, MAX_S_MAXAGE, secondsToJstMidnight } from "../../api/_lib/pageHtml.js";
import { MORNING_DIGEST_META } from "../../src/data/morningDigestCopy.js";
import { getJaT } from "../../api/_lib/botPage.js";
import enHandlerTop from "../../api/page-html/top.js";
import todayEntry from "../../api/page-html/today.js";
import venueEntry from "../../api/page-html/venue/[code].js";

assert.equal(typeof enHandlerTop, "function");
assert.equal(typeof todayEntry, "function");
assert.equal(typeof venueEntry, "function");

// 外枠は index.html と同じ形の見本（<title> と空の #root。page-head の差し込みは元の外枠に description・canonical が無いことを前提にする）。ファイルは読まない
const shell = '<!doctype html><html lang="ja"><head><title>見本</title></head><body>\n    <div id="root"></div>\n  </body></html>';
const t0 = await getJaT();
const env = { SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon-test", PAGE_HTML_ENABLED: "1" };
const NOW = Date.parse("2026-12-21T03:00:00Z"); // JST 12:00
let DAY = "2026-12-21"; // 入口の確かめだけ、実際の「今日」に替える
const rid = (v, n) => `${DAY}-${String(v).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
const RACES = [[2, 1], [2, 2], [5, 1], [5, 2], [5, 3]];
const VENUE_HEAD = { v: 1, kind: "venue", title: "桐生の今日", description: "説明", canonical: "https://www.boat-ai.jp/venue/2", jsonLd: [] };

function fetchFor({ fail = null } = {}) {
  return async (url) => {
    const u = decodeURIComponent(String(url));
    const ok = (body) => ({ ok: true, status: 200, text: async () => body, json: async () => body });
    if (fail === "all") throw new Error("ネットワーク");
    if (u.endsWith("/index.html")) return fail === "shell" ? { ok: false, status: 503 } : ok(shell);
    if (u.includes("/api/page-head/v1/venue/")) return fail === "head" ? { ok: false, status: 500 } : ok(JSON.stringify(VENUE_HEAD));
    if (fail === "data") return { ok: false, status: 500 };
    const inIds = (u.match(/race_id=in\.\(([^)]*)\)/)?.[1] ?? "").split(",").filter(Boolean);
    if (u.includes("/outer_alert_predictions")) return ok(RACES.map(([v, n]) => ({ race_id: rid(v, n), p_win: [0.3, 0.25, 0.15, 0.12, 0.1, 0.08] })));
    if (u.includes("/races?")) return ok(inIds.map((race_id) => ({ race_id, venue_code: Number(race_id.slice(11, 13)), race_number: Number(race_id.slice(14)), start_time: "13:00:00", cancellation_status: null })));
    return ok([]);
  };
}

async function call(kind, { url, method = "GET", fail = null, now = NOW, headers = {}, callEnv = env, fetchImpl = fetchFor({ fail }) } = {}) {
  const logs = [];
  const handler = createPageHtmlHandler(kind, { fetchImpl, env: callEnv, now: () => now, log: (l) => logs.push(l) });
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
  await handler({ method, url, headers: { host: "www.boat-ai.jp", ...headers } }, res);
  return { status: res.statusCode, headers: res.headers, body: res.body, logs };
}
// 止めている（既定: PAGE_HTML_ENABLED が無い・"1" 以外）: 直叩きでも本文を返さない。外枠だけ・no-store・noindex、Supabase と head は読まない
const offEnv = { SUPABASE_URL: env.SUPABASE_URL, SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY };
for (const callEnv of [offEnv, { ...offEnv, PAGE_HTML_ENABLED: "0" }, { ...offEnv, PAGE_HTML_ENABLED: "true" }]) {
  for (const [kind, url] of [["top", "/api/page-html/top"], ["today", "/api/page-html/today"], ["venue", "/venue/5"]]) {
    const urls = [];
    const inner = fetchFor();
    const off = await call(kind, { url, callEnv, fetchImpl: async (u, init) => (urls.push(String(u)), inner(u, init)) });
    assert.equal(off.status, 200);
    assert.equal(off.body, shell, `${kind}: 止めている間は外枠そのまま`);
    assert.ok(!off.body.includes("data-raw-body"));
    assert.equal(off.headers["x-robots-tag"], "noindex");
    assert.equal(off.headers["cache-control"], "no-cache, no-store, must-revalidate, s-maxage=0");
    assert.deepEqual(urls, ["https://www.boat-ai.jp/index.html"], `${kind}: 外枠の取得だけ（Supabase・head は1回も読まない）`);
  }
}
const offShellMissing = await call("top", { url: "/api/page-html/top", callEnv: offEnv, fail: "shell" });
assert.equal(offShellMissing.status, 302);
assert.equal(offShellMissing.headers["x-robots-tag"], "noindex");

const NO_STORE = "no-cache, no-store, must-revalidate, s-maxage=0";
const titleOf = (html) => html.match(/<title[^>]*>([^<]*)<\/title>/)[1];

// 成功: /today（全レース。title・meta は外枠のまま）
const today = await call("today", { url: "/api/page-html/today" });
assert.equal(today.status, 200);
assert.ok(!("x-robots-tag" in today.headers), "有効なときは noindex を付けない");
assert.match(today.headers["cache-control"], /^public, max-age=0, s-maxage=900, stale-while-revalidate=0$/);
assert.equal(today.headers["vercel-cache-tag"], "page-html,page-html-today");
// CDN 用の2本: 入（成功）のとき Cache-Control の s-maxage と同じ秒数、切・失敗は no-store のまま（vercel.json の鍵ごとの上書き用）
const sMax = /s-maxage=(\d+)/.exec(today.headers["cache-control"])[1];
assert.equal(today.headers["cdn-cache-control"], `max-age=${sMax}`);
assert.equal(today.headers["vercel-cdn-cache-control"], `max-age=${sMax}`);
assert.ok(Number(sMax) >= 1 && Number(sMax) <= MAX_S_MAXAGE);
const midnight = await call("today", { url: "/api/page-html/today", now: Date.parse("2026-12-21T14:50:00Z") }); // JST 23:50 → 0時まで600秒
assert.equal(midnight.headers["vercel-cdn-cache-control"], "max-age=600", "0時までの秒が上限より短いときはそちら");
assert.equal((await call("today", { url: "/api/page-html/today", fail: "data" })).headers["vercel-cdn-cache-control"], "no-store", "失敗は no-store");
assert.equal((await call("today", { url: "/api/page-html/today", callEnv: { ...env, PAGE_HTML_ENABLED: undefined } })).headers["vercel-cdn-cache-control"], "no-store", "切は no-store");
assert.match(today.body, /<div id="root"><div data-raw-body="today:[0-9a-f]{12}"><h1>本日のデータ一覧/);
assert.equal(today.body.match(/<a href="\/race\//g).length, 5, "全5レース");
assert.equal(titleOf(today.body), MORNING_DIGEST_META.title, "title は画面の /today と同じ");
assert.match(today.body, /<link[^>]*rel="canonical"[^>]*href="https:\/\/www\.boat-ai\.jp\/today"/);
assert.equal(today.body.match(/<meta[^>]*name="description"/g).length, 1);
assert.ok(today.body.includes("data-page-head"), "/today は head の差し込みの印がある");
// トップ: 会場ごとの件数だけ（/race へのリンクなし）
const top = await call("top", { url: "/api/page-html/top" });
assert.match(top.body, /data-raw-body="top:/);
assert.ok(top.body.includes("data-page-head"), "トップは head の差し込みの印がある");
assert.match(top.body, /<h1>🏁 本日開催中のレース 12\/21\(月\)<\/h1>/, "トップの見出しは画面の字");
assert.equal(titleOf(top.body), t0("meta.title"), "title は画面と同じ");
assert.match(top.body, /<link[^>]*rel="canonical"[^>]*href="https:\/\/www\.boat-ai\.jp\/"/);
assert.ok(!top.body.includes('href="/race/'));
assert.match(top.body, /<a href="\/venue\/2">/);
// 会場: その会場の分だけ・head を差し込む
const venue = await call("venue", { url: "/venue/5" });
assert.equal(venue.status, 200);
assert.equal(venue.body.match(/<a href="\/race\//g).length, 3);
assert.match(venue.body, /data-page-head/);
assert.equal(titleOf(venue.body), "桐生の今日");

// s-maxage は JST 0時を越えない
assert.equal(secondsToJstMidnight(Date.parse("2026-12-21T14:59:30Z")), 30);
assert.equal(MAX_S_MAXAGE, 900);
const late = await call("today", { url: "/today", now: Date.parse("2026-12-21T14:59:30Z") });
assert.match(late.headers["cache-control"], /s-maxage=30,/);

// 失敗は 200＋今の外枠＋no-store（本文も head も無い）。503 にしない
for (const [kind, url, fail] of [["today", "/today", "data"], ["venue", "/venue/5", "data"], ["venue", "/venue/5", "head"]]) {
  const r = await call(kind, { url, fail });
  assert.equal(r.status, 200, `${kind}/${fail}`);
  assert.equal(r.headers["cache-control"], NO_STORE);
  assert.equal(r.headers["vercel-cdn-cache-control"], "no-store");
  assert.equal(r.body, shell, "今の外枠そのまま");
  assert.equal(r.headers["vercel-cache-tag"], undefined);
  assert.equal(r.logs.length, 1);
}
// 外枠が取れない: /index.html へ 302（no-store）。ネットワーク全滅も同じ
for (const fail of ["shell", "all"]) {
  const r = await call("today", { url: "/today", fail });
  assert.equal(r.status, 302);
  assert.equal(r.headers.location, "/index.html");
  assert.equal(r.headers["cache-control"], NO_STORE);
}
// 入口の検査
for (const url of ["/venue/0", "/venue/25", "/venue/05", "/venue/abc", "/venue/"]) assert.equal((await call("venue", { url })).status, 404, url);
assert.equal((await call("today", { url: "/today", method: "POST" })).status, 405);
// クエリ違いの直叩き: 材料（Supabase）を読まず、クエリ無しのパスへ 308（CDN のキーが増えても毎回4表を読まない）。会場の code だけ許す
for (const [kind, url, to] of [["today", "/api/page-html/today?x=1", "/api/page-html/today"], ["top", "/api/page-html/top?utm_source=a&b=2", "/api/page-html/top"], ["venue", "/api/page-html/venue/5?x=1", "/api/page-html/venue/5"], ["today", "/api/page-html/today?code=5", "/api/page-html/today"]]) {
  let reads = 0;
  const r = await call(kind, { url, fetchImpl: async (...a) => { reads += 1; return fetchFor({ fail: null })(...a); } });
  assert.equal(r.status, 308, url);
  assert.equal(r.headers.location, to, url);
  assert.equal(r.headers["cache-control"], NO_STORE, url);
  assert.equal(r.headers["x-robots-tag"], "noindex", url);
  assert.equal(reads, 0, `${url}: 材料も外枠も読まない`);
}
assert.equal((await call("venue", { url: "/api/page-html/venue/5?code=5" })).status, 200, "会場の code は通す");
assert.equal((await call("today", { url: "/today", headers: { host: "evil.example/x" } })).status, 404, "host の形が違う");
const head = await call("today", { url: "/today", method: "HEAD" });
assert.equal(head.status, 200);
assert.equal(head.body, undefined);

// 入口（api/page-html/*.js）: 差し替えた外部取得・環境の下で、入口が正しい種類で動くこと。止めている既定と有効の両方
const saved = { fetch: globalThis.fetch, ...process.env };
DAY = jstDateOf(Date.now());
globalThis.fetch = fetchFor();
Object.assign(process.env, { SUPABASE_URL: env.SUPABASE_URL, SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY });
async function viaEntry(entry, url) {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
  await entry({ method: "GET", url, headers: { host: "www.boat-ai.jp" } }, res);
  return res;
}
try {
  delete process.env.PAGE_HTML_ENABLED;
  for (const [entry, url] of [[enHandlerTop, "/api/page-html/top"], [todayEntry, "/api/page-html/today"], [venueEntry, "/venue/5"]]) {
    const off = await viaEntry(entry, url);
    assert.equal(off.body, shell, `${url}: 既定は外枠だけ`);
    assert.equal(off.headers["x-robots-tag"], "noindex");
  }
  process.env.PAGE_HTML_ENABLED = "1";
  const viaTop = await viaEntry(enHandlerTop, "/api/page-html/top");
  assert.match(viaTop.body, /data-raw-body="top:/);
  assert.ok(!viaTop.body.includes('href="/race/'), "top は件数だけ");
  const viaToday = await viaEntry(todayEntry, "/api/page-html/today");
  assert.match(viaToday.body, /data-raw-body="today:/);
  assert.equal(viaToday.body.match(/<a href="\/race\//g).length, 5, "today は全レース");
  const viaVenue = await viaEntry(venueEntry, "/venue/5");
  assert.match(viaVenue.body, /data-raw-body="venue:/);
  assert.equal(viaVenue.body.match(/<a href="\/race\//g).length, 3, "venue はその会場の分だけ");
  assert.equal((await viaEntry(venueEntry, "/venue/0")).statusCode, 404, "venue の入口も会場コードを検査する");
} finally {
  globalThis.fetch = saved.fetch;
  for (const k of ["SUPABASE_URL", "SUPABASE_ANON_KEY", "PAGE_HTML_ENABLED"]) {
    if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
  }
}
console.log("verify-page-html-function: OK");
