/**
 * レースの画面で先に始めた全レースの取得を、画面の取得が引き取り、同じ取得が2回飛ばないことを守る。
 */
import assert from "node:assert/strict";
import {
  racePredictionsHref,
  racePredictionsPreloadTag,
  startEarlyFetch,
  takeEarlyFetch,
} from "../../src/pure/articlePreload.js";
import { getPredictions } from "../../src/services/predictionQueries2.js";

const DATE = "2026-01-02";
const HREF = `/api/predictions/${DATE}?light=true`;
const down = () => new Response("{}", { status: 503, headers: { "x-upstream-status": "503" } });

for (const prefix of ["", "/en", "/zh-TW", "/ko"]) {
  assert.equal(racePredictionsHref(`${prefix}/race/${DATE}-01-12`), HREF);
}
for (const path of ["/", "/venue/1", `/race/${DATE}-01-12/assist`, `/races/${DATE}`, "/race/abc", "/racer/4320"]) {
  assert.equal(racePredictionsHref(path), null, path);
}
const tag = racePredictionsPreloadTag();
assert.equal(tag.injectTo, "head-prepend");
for (const part of [String(startEarlyFetch), String(racePredictionsHref)]) {
  assert.ok(tag.children.includes(part), "script に関数の文が入る");
}

const asked = [];
const answer = (url) => {
  asked.push(String(url));
  return Promise.resolve(down());
};
globalThis.fetch = answer;
const count = () => asked.splice(0).length;

// 対象でない画面では何も始めない
startEarlyFetch(null, globalThis);
assert.equal(count(), 0);
assert.equal(takeEarlyFetch(HREF, answer, globalThis), null);

// 先に始めた分を画面の取得が引き取り、要求は全部で1回。2度目は自分で取る
startEarlyFetch(HREF, globalThis);
assert.equal((await getPredictions(DATE, { light: true })).fetchFailed, true);
assert.equal(count(), 1);
assert.equal(takeEarlyFetch(HREF, answer, globalThis), null, "引き取るのは1度だけ");

// URL が違えば引き取らない
startEarlyFetch(HREF, globalThis);
assert.equal(takeEarlyFetch("/api/predictions/2026-01-03?light=true", answer, globalThis), null);
count();
delete globalThis.__boataiEarlyFetch;

// 先の取得が失敗していれば取り直す
const win = { fetch: () => Promise.reject(new Error("offline")) };
startEarlyFetch(HREF, win);
assert.equal((await takeEarlyFetch(HREF, answer, win)).status, 503);
assert.equal(count(), 1);

console.log("OK: レースの画面の先取り");
