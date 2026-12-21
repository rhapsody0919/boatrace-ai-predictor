// 本番の出走表（race_info・races_init）と結果（result・result_catchup）のジョブが、racelist・raceresult のパスのブレーカーで止まり絞られることを守る（ADR-0101 の追記 2026-12-09 の (i)）
// - racelist・raceresult の 403 を1回受けると、共通の politeFetch がそのパスのブレーカーを開き、次の取得は取りに行かず BreakerOpenError（odds3t 等の登録していないパスは開かない）
// - そのパスが開いていれば、4つのジョブは起動の始めに claim せずに終わる（isBreakerOpen が open）。ほかのパス（beforeinfo）が開いても出走表・結果のジョブは止まらない
// - 閉じた後の絞り（throttledKeys）にそのパスのキーが入る
// 外部接続なし（ブレーカーは差し替え）
import { test } from "node:test";
import assert from "node:assert/strict";
import { SCRAPE_JOBS } from "../lib/scrapeJobs/registry.js";
import { createPoliteFetch, pathKeyOf } from "../lib/scrapeJobs/politeFetch.js";
import { isBreakerOpen, throttledKeys } from "../lib/scrapeJobs/cronWrapperParts.js";
import { BreakerOpenError, createCircuitBreaker } from "../lib/scrapeJobs/circuitBreaker.js";

const RL = "host:boatrace.jp/owpc/pc/race/racelist";
const RR = "host:boatrace.jp/owpc/pc/race/raceresult";
const BI = "host:boatrace.jp/owpc/pc/race/beforeinfo";
const PATHS = { race_info: RL, races_init: RL, result: RR, result_catchup: RR };
const breakerWith = (openKey, throttled = null) => ({
  check: async (key) => {
    if (key === openKey) throw new BreakerOpenError(key, Date.now() + 1800000);
  },
  isThrottled: (key) => key === throttled,
});

test("racelist・raceresult の 403 でパスのブレーカーが開き、次は取りに行かない（登録していないパスは開かない）", async () => {
  for (const url of ["https://www.boatrace.jp/owpc/pc/race/racelist", "https://www.boatrace.jp/owpc/pc/race/raceresult"]) {
    const breaker = createCircuitBreaker({ now: () => 11_000_000 });
    let n = 0;
    const f = createPoliteFetch({ breaker, sleep: async () => {}, canaryUrls: {}, fetchImpl: async () => (n++, new Response("", { status: 403 })) });
    await assert.rejects(f(`${url}?rno=1&jcd=02&hd=20261209`), BreakerOpenError);
    await assert.rejects(f(`${url}?rno=2&jcd=02&hd=20261209`), BreakerOpenError);
    assert.equal(n, 1, `${url} は2回目を取りに行かない`);
    assert.ok(breaker.snapshot(pathKeyOf(url)).openUntil > 11_000_000, url);
  }
  const breaker = createCircuitBreaker({ now: () => 11_000_000 });
  const f = createPoliteFetch({ breaker, sleep: async () => {}, canaryUrls: {}, fetchImpl: async () => new Response("", { status: 403 }) });
  assert.equal((await f("https://www.boatrace.jp/owpc/pc/race/odds3t?rno=1")).status, 403);
  assert.equal(breaker.snapshot(pathKeyOf("https://www.boatrace.jp/owpc/pc/race/odds3t")).openUntil, 0);
});

test("そのパスが開いていれば出走表・結果のジョブは起動の始めに止まり、ほかのパスでは止まらない", async () => {
  for (const [job, key] of Object.entries(PATHS)) {
    const def = SCRAPE_JOBS[job];
    const open = await isBreakerOpen(breakerWith(key), def, Date.now());
    assert.deepEqual([open.open, open.host, open.skipped], [true, key, "breaker_open"], job);
    assert.equal((await isBreakerOpen(breakerWith(BI), def, Date.now())).open, false, `${job} は beforeinfo のパスでは止まらない`);
    assert.deepEqual(throttledKeys(breakerWith(null, key), def), [key], `${job} は閉じた後に絞る`);
  }
});
