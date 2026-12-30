// レース詳細の束の口（ADR-0122 決定4・5）の、要求の検査・同時の要求の1回化・控える条件・失敗の status を守る
import assert from "node:assert/strict";
import { createRaceBundleHandler, selfOrigin } from "../../api/_lib/raceBundleHandler.js";

console.warn = () => {};
console.error = () => {};
let clock = 0;
let builds = 0;
let next = {};
const handle = createRaceBundleHandler({
  today: () => "2026-03-02",
  now: () => clock,
  build: async () => {
    builds += 1;
    await new Promise((resolve) => setImmediate(resolve));
    return { reads: new Map(), refused: [], timedOut: false, error: null, ...next };
  },
});
const reads = (...statuses) => new Map(statuses.map((status, i) => [`k${i}`, { status, text: "[1]" }]));
const get = (raceId, part = "first") => handle("GET", `?race_id=${raceId}&part=${part}`, "http://localhost:1");
const fresh = () => {
  clock += 60_000;
};

for (const [method, search] of [
  ["POST", "?race_id=2026-03-01-12-11"],
  ["GET", ""],
  ["GET", "?race_id=2026-03-01-25-11&part=first"],
  ["GET", "?race_id=2026-03-01-12-13&part=first"],
  ["GET", "?race_id=2026-03-01-12-11"],
  ["GET", "?race_id=2026-03-01-12-11&part=all"],
  ["GET", "?part=first&race_id=2026-03-01-12-11"],
  ["GET", "?race_id=2026-03-01-12-11&part=first&x=1"],
]) {
  assert.deepEqual(await handle(method, search, "http://localhost:1"), { status: 400, cache: "no-store" }, search);
}
assert.equal(builds, 0, "形の違う要求で作った");

// 暦に無い日・記録より前・先すぎる日は、作らずに 404（CDN にも置く）
for (const date of ["2019-03-31", "2026-02-30", "2026-03-04", "0000-01-01"]) {
  const r = await get(`${date}-12-11`);
  assert.equal(r.status, 404, date);
  // 先の日付は後で有効になるので短く、ほかは長く控える
  assert.match(r.cache, date === "2026-03-04" ? /s-maxage=60$/ : /s-maxage=3600/);
}
assert.equal(builds, 0, "あり得ない日で作った");

// 予想の取得先は、自分の host だけ
const vercel = { VERCEL: "1", VERCEL_URL: "a-b.vercel.app" };
assert.equal(selfOrigin("www.boat-ai.jp", vercel), "https://www.boat-ai.jp");
assert.equal(selfOrigin("a-b.vercel.app", vercel), "https://a-b.vercel.app");
assert.equal(selfOrigin("localhost:3000", {}), "http://localhost:3000");
for (const host of ["evil.invalid", "www.boat-ai.jp.evil.invalid", "other.vercel.app", "localhost:3000", undefined, ""])
  assert.equal(selfOrigin(host, vercel), null, `${host}`);
assert.equal(selfOrigin("evil.invalid", {}), null);
assert.deepEqual(await handle("GET", "?race_id=2026-03-01-12-11&part=first", null), { status: 403, cache: "no-store" });
assert.equal(builds, 0, "自分でない host で作った");

next = { reads: reads(200, 206) };
const all = await Promise.all(Array.from({ length: 100 }, () => get("2026-03-01-12-11")));
assert.equal(builds, 1, "同時の100本で1回でない");
assert.ok(all.every((r) => r.body === all[0].body));
assert.deepEqual(JSON.parse(all[0].body).entries, { k0: [200, [1]], k1: [206, [1]] });
assert.match(all[0].cache, /s-maxage=3600.*stale-while-revalidate.*stale-if-error/); // 昨日
assert.match((await get("2026-02-27-12-11")).cache, /s-maxage=21600.*stale-while-revalidate.*stale-if-error/);
builds -= 1;
await get("2026-03-01-12-11");
assert.equal(builds, 1, "成功を覚えていない");
assert.match((await get("2026-03-02-12-11")).cache, /s-maxage=30,/);

await get("2026-03-01-12-11", "rest");
assert.equal(builds, 3, "2本の束は別に作る・控える");

// 1つでも失敗した束は CDN に置かず、数秒だけ覚える
fresh();
next = { reads: reads(200, 500) };
builds = 0;
const partial = await get("2026-03-01-12-11");
assert.equal(partial.status, 200);
assert.equal(partial.cache, "no-store");
assert.equal(JSON.parse(partial.body).entries.k1[0], 500);
clock += 2_000;
await get("2026-03-01-12-11");
assert.equal(builds, 1);
clock += 2_000;
await get("2026-03-01-12-11");
assert.equal(builds, 2, "失敗を覚え続けた");

// 無いレースは、2本の束をまたいで短く覚える
fresh();
next = { error: Object.assign(new Error("x"), { code: "RACE_NOT_FOUND" }) };
builds = 0;
for (let i = 0; i < 20; i += 1) {
  const r = await get("2026-03-01-24-12", i % 2 ? "rest" : "first");
  assert.equal(r.status, 404);
  assert.match(r.cache, /s-maxage=60$/);
  clock += 1_000;
}
assert.equal(builds, 1, "無いレースの連打で作り直した");
clock += 60_000;
await get("2026-03-01-24-12");
assert.equal(builds, 2, "無いと覚え続けた");

for (const [state, status] of [
  [{ error: new Error("x"), timedOut: true }, 504],
  [{ error: Object.assign(new Error("x"), { code: "PREDICTIONS_FAILED" }) }, 502],
  [{ error: new Error("bug") }, 500],
]) {
  fresh();
  next = state;
  assert.deepEqual(await get("2026-03-01-12-11"), { status, cache: "no-store" });
}

console.log("OK: 束の口");
