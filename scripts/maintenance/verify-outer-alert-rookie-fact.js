#!/usr/bin/env node
/**
 * AI予想タブの新人の事実の1行（src/pure/outerAlertRookie.js）が、rookie_daily の1行からレースの月（途中）と前の月だけを決まった文で出すことを守る。
 * DB・ネットワークは使わない（純粋関数を直に呼ぶ）。
 *
 * 確かめること:
 *   - 文は「記録上n走・3着以内 当月途中 N走中n回・前月 N'走中n'回」（「n/N」は日付に読めるので使わない、number-wording.md 9行目）
 *   - それより古い月は出さない。走の無い月（行が無い・n=0）は出さない。どちらも無ければ「記録上n走」だけ
 *   - 1月のレースの前の月は前の年の12月
 *   - 数でない・負・top3>n・月や日の形が違う値は RangeError（黙って0にしない）
 */
import assert from "node:assert/strict";
import { rookieFactLine } from "../../src/pure/outerAlertRookie.js";

const rec = (runs, months) => ({ runs_before: runs, monthly_top3: months });

assert.equal(
  rookieFactLine(rec(84, [{ m: "2026-10", n: 30, top3: 5 }, { m: "2026-11", n: 31, top3: 7 }, { m: "2026-12", n: 9, top3: 4 }]), "2026-12-12"),
  "記録上84走・3着以内 12月途中 9走中4回・11月 31走中7回",
);
// 月の1日は当月の走がまだ無い
assert.equal(rookieFactLine(rec(40, [{ m: "2026-11", n: 31, top3: 7 }]), "2026-12-01"), "記録上40走・3着以内 11月 31走中7回");
// 前の月に走が無い（n=0 の行も出さない）
assert.equal(rookieFactLine(rec(12, [{ m: "2026-11", n: 0, top3: 0 }, { m: "2026-12", n: 12, top3: 2 }]), "2026-12-20"), "記録上12走・3着以内 12月途中 12走中2回");
// 記録上の走が無い・2か月とも走が無い
assert.equal(rookieFactLine(rec(0, []), "2026-12-12"), "記録上0走");
assert.equal(rookieFactLine(rec(50, [{ m: "2026-08", n: 20, top3: 3 }]), "2026-12-12"), "記録上50走");
// 年をまたぐ
assert.equal(rookieFactLine(rec(70, [{ m: "2025-12", n: 30, top3: 9 }, { m: "2026-01", n: 6, top3: 1 }]), "2026-01-15"), "記録上70走・3着以内 1月途中 6走中1回・12月 30走中9回");

// 日付に読める「n/N」は出さない
assert.doesNotMatch(rookieFactLine(rec(84, [{ m: "2026-12", n: 9, top3: 4 }]), "2026-12-12"), /\d\/\d/);
assert.throws(() => rookieFactLine(rec(-1, []), "2026-12-12"), RangeError);
assert.throws(() => rookieFactLine(rec(1.5, []), "2026-12-12"), RangeError);
assert.throws(() => rookieFactLine(rec(10, null), "2026-12-12"), RangeError);
assert.throws(() => rookieFactLine(rec(10, [{ m: "2026-12", n: 3, top3: 4 }]), "2026-12-12"), RangeError);
assert.throws(() => rookieFactLine(rec(10, [{ m: "2026/12", n: 3, top3: 1 }]), "2026-12-12"), RangeError);
assert.throws(() => rookieFactLine(rec(10, [{ m: "2026-12", n: "3", top3: 1 }]), "2026-12-12"), RangeError);
assert.throws(() => rookieFactLine(rec(10, []), "2026-13-01"), RangeError);

console.log("OK: 新人の事実の1行（rookieFactLine）");
