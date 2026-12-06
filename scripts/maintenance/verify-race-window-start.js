#!/usr/bin/env node
/**
 * レース詳細の過去の窓（90日・180日）の起点が、見た日でなくレースの日になること（raceWindowStart、definition-unify E-22・windows-inventory §8.1）。
 *
 * 見た日から数えると、過去のレースでは窓が短くなり、90日より前のレースでは0件になる。
 * 起点はレースの日と見た日の早い方（未来のレースは見た日）、race_id が読めないときは見た日。
 */
import assert from "node:assert/strict";
import { raceWindowStart } from "../../src/pure/raceId.js";

const now = new Date("2026-12-06T03:00:00Z");

// 過去のレース: レースの日から数える（見た日から数えると 2026-09-07）
assert.equal(raceWindowStart("2026-06-01-12-05", 90, now), "2026-03-03");
// 90日より前のレースでも窓がレースの前に取れる
assert.equal(raceWindowStart("2025-12-10-01-01", 180, now), "2025-06-13");
// 今日のレース: 見た日と同じ
assert.equal(raceWindowStart("2026-12-06-04-12", 90, now), "2026-09-07");
// 未来のレース（前日の出走表）: 見た日から（まだ無い日を窓に入れない）
assert.equal(raceWindowStart("2026-12-07-04-01", 90, now), "2026-09-07");
// 読めない race_id: 見た日（今までの動き）
assert.equal(raceWindowStart("bad", 90, now), "2026-09-07");
assert.equal(raceWindowStart(null, 14, now), "2026-11-22");
// 月・年・閏年をまたぐ
assert.equal(raceWindowStart("2026-01-01-01-01", 1, now), "2025-12-31");
assert.equal(raceWindowStart("2024-03-01-01-01", 1, now), "2024-02-29");

console.log("verify-race-window-start: OK");
