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
import { cacheTtlMs, TODAY_CACHE_TTL } from "../../src/pure/cacheTtl.js";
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

// 時間の上限を過ぎた先取りは使わない（画面が保存の値で描いた後、次の取り直しに古い返事を渡さない）
startEarlyFetch(HREF, globalThis);
assert.equal(takeEarlyFetch(HREF, answer, globalThis, Date.now() + TODAY_CACHE_TTL + 1000), null);
assert.equal(globalThis.__boataiEarlyFetch, undefined, "期限切れは捨てる");
count();

// 画面が端末の保存を使う（withCache が取りに行かない）時は始めない。判定は cacheTtlMs と同じ
const now = Date.now();
const day = (ms) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
const HOUR = 3600000;
for (const date of [day(now - 48 * HOUR), day(now), day(now + 48 * HOUR)]) {
  for (const age of [1000, 59000, 61000, 29 * 60000, 31 * 60000, 72 * HOUR]) {
    const key = `predictions-light-${date}`;
    const fresh = age < cacheTtlMs(key, now - age, now);
    const saved = JSON.stringify({ data: { date, races: [] }, timestamp: now - age });
    const started = [];
    startEarlyFetch(`/api/predictions/${date}?light=true`, {
      localStorage: { getItem: (k) => (k === `boatai:${key}` ? saved : null) },
      fetch: (u) => (started.push(u), Promise.resolve(down())),
    });
    assert.equal(started.length, fresh ? 0 : 1, `${date} 保存から${age}ms`);
  }
}
// 保存が読めない端末では始める
const blocked = [];
startEarlyFetch(HREF, {
  localStorage: { getItem: () => { throw new Error("denied"); } },
  fetch: (u) => (blocked.push(u), Promise.resolve(down())),
});
assert.equal(blocked.length, 1);

console.log("OK: レースの画面の先取り");
