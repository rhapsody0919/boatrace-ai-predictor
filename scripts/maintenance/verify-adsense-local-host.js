#!/usr/bin/env node
// 手元と CI（localhost）で本物の AdSense を読み込まず、本番の host では読み込むことを守る（無効トラフィックを出さない）
import assert from "node:assert/strict";

const appended = [];
globalThis.window = { location: { hostname: "" } };
globalThis.document = {
  querySelector: () => null,
  createElement: () => ({}),
  head: { appendChild: (el) => appended.push(el) },
};

const { initAdSense } = await import("../../src/utils/analytics.js");

const loadedOn = (hostname) => {
  appended.length = 0;
  window.location.hostname = hostname;
  initAdSense();
  return appended.map((el) => new URL(el.src).hostname);
};

for (const host of ["localhost", "127.0.0.1", "[::1]", "app.localhost"]) {
  assert.deepEqual(loadedOn(host), [], `${host} では読み込まない`);
}
assert.deepEqual(loadedOn("www.boat-ai.jp"), ["pagead2.googlesyndication.com"]);
console.log("OK: localhost では AdSense を読み込まない");
