/**
 * IndexNow の更新 URL の送信（scripts/lib/indexNow.js）と鍵ファイルの関数（api/indexnow-key.js）の検証。外へは繋がない（偽の fetch）。
 * 守ること: sitemap の lastmod が今日（JST）以降で自分の host の URL だけを送る・上限を超えたら切って知らせる・鍵が無ければ error・
 * shadow は送らない・live は api.indexnow.org へ host・key・keyLocation・urlList を POST し 200/202 だけ成功・403 等は error・
 * 鍵ファイルは環境変数と一致したときだけ鍵を返し、他は 404（repo に鍵の値を置かない）。
 * 使い方: node scripts/maintenance/verify-indexnow.js
 */
import assert from "node:assert/strict";
import { parseSitemap, pickChangedUrls, jstDate, createIndexNowRun, INDEXNOW_ENDPOINT, SITEMAP_URL } from "../lib/indexNow.js";
import keyHandler from "../../api/indexnow-key.js";

const KEY = "abcd1234-test-key";
const XML = `<urlset xmlns:xhtml="x">
<url><loc>https://www.boat-ai.jp/</loc><xhtml:link rel="alternate" href="https://www.boat-ai.jp/en/"/><lastmod>2026-12-21</lastmod></url>
<url><loc>https://www.boat-ai.jp/old</loc><lastmod>2026-12-01</lastmod></url>
<url><loc>https://www.boat-ai.jp/a?x=1&amp;y=2</loc><lastmod>2026-12-21</lastmod></url>
<url><loc>https://other.example/z</loc><lastmod>2026-12-21</lastmod></url>
<url><loc>https://www.boat-ai.jp/nolast</loc></url>
</urlset>`;
const NOW = new Date("2026-12-20T21:30:00Z"); // JST 12-21 06:30

assert.equal(jstDate(NOW), "2026-12-21");
const entries = parseSitemap(XML);
assert.equal(entries.length, 5);
assert.equal(entries[2].loc, "https://www.boat-ai.jp/a?x=1&y=2");
assert.equal(entries[4].lastmod, null);
const p = pickChangedUrls(entries, { sinceDate: "2026-12-21" });
assert.deepEqual(p.urls, ["https://www.boat-ai.jp/", "https://www.boat-ai.jp/a?x=1&y=2"]);
const capped = pickChangedUrls(entries, { sinceDate: "2026-12-21", cap: 1 });
assert.equal(capped.urls.length, 1);
assert.equal(capped.truncated, true);
assert.equal(capped.found, 2);

const mkFetch = (postStatus, calls) => async (url, init) => {
  calls.push({ url, init });
  if (url === SITEMAP_URL) return { ok: true, status: 200, text: async () => XML };
  return { ok: postStatus < 400, status: postStatus, text: async () => "" };
};
const run = (env, mode, status, calls) =>
  createIndexNowRun({ fetchImpl: mkFetch(status, calls), env })({ mode, now: () => NOW });

let calls = [];
let r = await run({}, "live", 200, calls);
assert.equal(r.outcome, "error");
assert.equal(calls.length, 0, "鍵が無ければ何も取りに行かない");

calls = [];
r = await run({ INDEXNOW_KEY: KEY }, "shadow", 200, calls);
assert.equal(r.report.wouldSend, 2);
assert.equal(calls.filter((c) => c.url === INDEXNOW_ENDPOINT).length, 0, "shadow は送らない");

calls = [];
r = await run({ INDEXNOW_KEY: KEY }, "live", 202, calls);
const post = calls.find((c) => c.url === INDEXNOW_ENDPOINT);
const body = JSON.parse(post.init.body);
assert.equal(post.init.method, "POST");
assert.deepEqual(body, { host: "www.boat-ai.jp", key: KEY, keyLocation: `https://www.boat-ai.jp/${KEY}.txt`, urlList: p.urls });
assert.equal(r.report.sent, 2);

for (const bad of [403, 422, 429]) {
  r = await run({ INDEXNOW_KEY: KEY }, "live", bad, []);
  assert.equal(r.outcome, "error", `HTTP ${bad} は error`);
}

const respond = (key, envKey) => {
  const prev = process.env.INDEXNOW_KEY;
  if (envKey === undefined) delete process.env.INDEXNOW_KEY;
  else process.env.INDEXNOW_KEY = envKey;
  const out = { headers: {} };
  const res = { setHeader: (k, v) => (out.headers[k] = v), end: (b) => (out.body = b), set statusCode(v) { out.status = v; } };
  keyHandler({ url: `/api/indexnow-key?key=${key}` }, res);
  if (prev === undefined) delete process.env.INDEXNOW_KEY;
  else process.env.INDEXNOW_KEY = prev;
  return out;
};
assert.deepEqual([respond(KEY, KEY).status, respond(KEY, KEY).body], [200, KEY]);
assert.equal(respond("other-key-0000", KEY).status, 404);
assert.equal(respond(KEY, undefined).status, 404);
assert.equal(respond("", "").status, 404);

console.log("verify-indexnow: OK");
