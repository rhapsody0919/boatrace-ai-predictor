// レース詳細の束（ADR-0122）の鍵が、同じ読みなら並びや符号の違いで外れず、違う読みなら重ならないことと、失敗の分け方を守る
import assert from "node:assert/strict";
import {
  BUNDLE_FRESH_MS,
  bundleKey,
  classifyBundleStatus,
  classifyReadStatus,
  isPlainRead,
  retryDelayMs,
} from "../../src/pure/raceBundle.js";

const key = (url, body, method = "GET") => bundleKey(method, url, body);
const base = key("https://a.invalid/rest/v1/t?select=a%2Cb&id=in.%283%2C1%29&d=gte.1&d=lte.9");

// ホスト・引数の並び・符号・in の並びの違いは同じ鍵
assert.equal(key("/rest/v1/t?d=lte.9&d=gte.1&id=in.(1,3)&select=a,b"), base);
assert.equal(key("http://b.invalid/rest/v1/t?id=in.(1,3)&select=a,b&d=gte.1&d=lte.9"), base);
assert.equal(bundleKey("get", "/rest/v1/t?select=a,b&id=in.(1,3)&d=gte.1&d=lte.9"), base);
assert.equal(key("/rest/v1/t?id=not.in.(b,a)"), key("/rest/v1/t?id=not.in.(a,b)"));

// 違う読みは違う鍵
for (const other of [
  "/rest/v1/u?select=a,b&id=in.(1,3)&d=gte.1&d=lte.9",
  "/rest/v1/t?select=a,b&id=in.(1,4)&d=gte.1&d=lte.9",
  "/rest/v1/t?select=a,b&id=in.(1,3)&d=gte.1",
  "/rest/v1/t?select=b,a&id=in.(1,3)&d=gte.1&d=lte.9",
])
  assert.notEqual(key(other), base, other);
// 値の中の & は引数の区切りと重ならない
assert.notEqual(key("/rest/v1/t?a=1%26b%3D2"), key("/rest/v1/t?a=1&b=2"));
assert.notEqual(key("/rest/v1/rpc/f", '{"p":1}', "POST"), key("/rest/v1/rpc/f", '{"p":2}', "POST"));
// 引用符のある一覧は並べ替えない。壊れた % でも投げない
assert.notEqual(key('/rest/v1/t?n=in.("b","a")'), key('/rest/v1/t?n=in.("a","b")'));
assert.equal(typeof key("/rest/v1/t?n=%E0%A4%A"), "string");

assert.equal(isPlainRead("application/json", null), true);
assert.equal(isPlainRead(undefined, undefined), true);
assert.equal(isPlainRead("application/vnd.pgrst.object+json", null), false);
assert.equal(isPlainRead("*/*", "count=exact"), false);

assert.equal(classifyBundleStatus(200), "use");
for (const status of [403, 404, 500]) assert.equal(classifyBundleStatus(status), "direct", `${status}`);
for (const status of [null, 302, 400, 429, 502, 503, 504])
  assert.equal(classifyBundleStatus(status), "retry", `${status}`);

assert.equal(classifyReadStatus(200), "use");
assert.equal(classifyReadStatus(206), "use");
for (const status of [500, 502, 504]) assert.equal(classifyReadStatus(status), "upstream-failure");
for (const status of [400, 401, 404, 416]) assert.equal(classifyReadStatus(status), "pass-through");

assert.equal(retryDelayMs(0), 3000);
assert.ok(retryDelayMs(0.9999) < 8000 && retryDelayMs(0.9999) > 7000);
assert.equal(BUNDLE_FRESH_MS, 30000);

console.log("OK: 束の鍵と失敗の分け方");
