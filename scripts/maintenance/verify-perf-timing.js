#!/usr/bin/env node
/**
 * 速さの計測の値: キャッシュから読んだ回を通信の回に混ぜない・隠れた後の LCP を送らないことを照らす。
 *
 * 混ざると、再び来た人の割合や裏のタブの多さで値が動き、束を減らす前後を比べられなくなる。
 *
 *   node scripts/maintenance/verify-perf-timing.js
 */
import assert from "node:assert/strict";
import { resourceCacheKind, perfEventName, lcpValue } from "../../src/pure/perfTiming.js";

assert.equal(resourceCacheKind({ transferSize: 1300, encodedBodySize: 1000 }), "net");
assert.equal(resourceCacheKind({ transferSize: 0, encodedBodySize: 1000 }), "cache");
assert.equal(resourceCacheKind({ transferSize: 300, encodedBodySize: 1000 }), "cache", "304 の確かめ");
assert.equal(resourceCacheKind({ transferSize: 300, encodedBodySize: 0 }), "cache", "304（Chromium は本文 0）");
assert.equal(resourceCacheKind({ transferSize: 0, encodedBodySize: 0 }), "unk");
assert.equal(resourceCacheKind({ encodedBodySize: 1000 }), "unk", "transferSize が無いブラウザ");
assert.equal(resourceCacheKind(undefined), "unk");

assert.equal(perfEventName("lcp", "cache"), "perf_lcp_cache");

const entries = [{ startTime: 800.4 }, { startTime: 2500.6 }];
assert.equal(lcpValue(entries), 2501);
assert.equal(lcpValue(entries, 1000), 800, "隠れた後の候補は使わない");
assert.equal(lcpValue(entries, 500), null);
assert.equal(lcpValue([]), null);

console.log("verify-perf-timing: ok");
