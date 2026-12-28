#!/usr/bin/env node
/**
 * 画面の塊が取れない時の読み直しが輪にならない・行き先を離れた人やつながっていない人を読み直さないことを照らす。
 *
 *   node scripts/maintenance/verify-chunk-reload.js
 */
import assert from "node:assert/strict";
import { shouldReloadForChunk, CHUNK_RELOAD_GUARD_MS } from "../../src/pure/chunkReload.js";

const base = { startPath: "/about", path: "/about", online: true, lastReloadAt: 0, now: 1_000_000 };
assert.equal(shouldReloadForChunk(base), true);
assert.equal(shouldReloadForChunk({ ...base, path: "/" }), false, "待つ間に戻った");
assert.equal(shouldReloadForChunk({ ...base, online: false }), false);
assert.equal(shouldReloadForChunk({ ...base, lastReloadAt: base.now - 1000 }), false, "読み直した直後にまた失敗");
assert.equal(shouldReloadForChunk({ ...base, lastReloadAt: base.now - CHUNK_RELOAD_GUARD_MS }), true);

console.log("verify-chunk-reload: ok");
