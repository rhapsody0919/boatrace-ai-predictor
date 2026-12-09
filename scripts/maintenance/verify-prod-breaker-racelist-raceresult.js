// 本番の出走表（race_info・races_init）と結果（result・result_catchup）のジョブが、racelist・raceresult のパスのブレーカーで止まり絞られることを守る（ADR-0101 の追記 2026-12-09 の (i)）
// - 403 でパスを開くキーの集合（DEFAULT_BLOCK_PATH_KEYS）に racelist・raceresult が入る
// - そのパスが開いていれば、4つのジョブは起動の始めに claim せずに終わる（isBreakerOpen が open）。ほかのパス（beforeinfo）が開いても出走表・結果のジョブは止まらない
// - 閉じた後の絞り（throttledKeys）にそのパスのキーが入る
// 外部接続なし（ブレーカーは差し替え）
import { test } from "node:test";
import assert from "node:assert/strict";
import { SCRAPE_JOBS } from "../lib/scrapeJobs/registry.js";
import { DEFAULT_BLOCK_PATH_KEYS } from "../lib/scrapeJobs/politeFetch.js";
import { isBreakerOpen, throttledKeys } from "../lib/scrapeJobs/cronWrapperParts.js";
import { BreakerOpenError } from "../lib/scrapeJobs/circuitBreaker.js";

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

test("403 で開くパスに racelist・raceresult が入る", () => {
  assert.ok(DEFAULT_BLOCK_PATH_KEYS.has(RL));
  assert.ok(DEFAULT_BLOCK_PATH_KEYS.has(RR));
  assert.ok(DEFAULT_BLOCK_PATH_KEYS.has(BI));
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
