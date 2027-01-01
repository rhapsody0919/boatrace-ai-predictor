/**
 * レースの画面の先読み（src/pure/articlePreload.js）が、画面の取得と同じ URL をレースの画面だけで取ることを守る。
 * URL が違うと使い回されず、同じ取得が2回飛ぶ。
 */
import assert from "node:assert/strict";
import vm from "node:vm";
import {
  racePredictionsHref,
  racePredictionsPreloadTag,
} from "../../src/pure/articlePreload.js";
import { getPredictions } from "../../src/services/predictionQueries2.js";

const DATE = "2026-01-02";
const HREF = `/api/predictions/${DATE}?light=true`;

for (const prefix of ["", "/en", "/zh-TW", "/ko"]) {
  assert.equal(racePredictionsHref(`${prefix}/race/${DATE}-01-12`), HREF);
}
for (const path of ["/", "/venue/1", `/race/${DATE}-01-12/assist`, `/races/${DATE}`, "/race/abc", "/racer/4320"]) {
  assert.equal(racePredictionsHref(path), null, path);
}

// head に入る script の文そのものを動かす
const run = (pathname) => {
  const links = [];
  vm.runInNewContext(racePredictionsPreloadTag().children, {
    location: { pathname },
    document: { createElement: () => ({}), head: { appendChild: (l) => links.push(l) } },
  });
  return links;
};
assert.equal(run("/").length, 0);
assert.deepEqual({ ...run(`/race/${DATE}-01-12`)[0] }, { rel: "preload", as: "fetch", crossOrigin: "anonymous", href: HREF });

// 画面が頼む URL（取得の関数を実際に呼んで拾う）
const asked = [];
globalThis.fetch = async (url) => {
  asked.push(String(url));
  return new Response("{}", { status: 503, headers: { "x-upstream-status": "503" } });
};
await getPredictions(DATE, { light: true }).catch(() => {});
assert.equal(asked[0], HREF);

console.log("OK: レースの画面の先読み");
