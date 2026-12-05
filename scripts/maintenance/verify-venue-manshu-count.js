// 会場の万舟率の数え方（count-venue-manshu.mjs の tallyManshu）が、会場の要約と同じ除外を通ったレースだけを数え、3連単の配当の無いレースを母数から外し、1万円ちょうどを万舟に入れることを守る
import assert from "node:assert/strict";
import fs from "node:fs";
import { tallyManshu, MANSHU_MIN_PAYOUT, TECHNIQUES_PATH } from "../analysis/venue-summary-stats/count-venue-manshu.mjs";
import { venueSummaryRacesFromFacts } from "../lib/venueSummaryFacts.js";

const included = (r) => venueSummaryRacesFromFacts([r], []).races.length === 1;
const row = (id, venue, payout, extra = {}) => ({
  race_id: id,
  era: "main",
  race_date: id.slice(0, 10),
  venue_code: venue,
  has_result: true,
  race_status: null,
  technique: "逃げ",
  finish_order: [1, 2, 3],
  payout_3tan: payout,
  ...extra,
});

const rows = [
  row("2026-10-01-01-01", 1, 9990), // 万舟でない
  row("2026-10-01-01-02", 1, 10000), // ちょうど1万円は万舟
  row("2026-10-01-01-03", 1, 54320), // 万舟
  row("2026-10-01-01-04", 1, null), // 配当なし: レースには数え、母数から外す
  row("2026-10-01-24-01", 24, 12000),
  row("2026-10-01-24-02", 24, 30000, { race_status: "no_race" }), // 不成立は会場の要約と同じく除く
  row("2026-10-01-24-03", 24, 30000, { technique: null }), // 決まり手なしも除く
  row("2026-10-01-24-04", 24, 30000, { finish_order: [] }), // 1着なしも除く
  row("2025-11-01-24-05", 24, 20000, { era: "kb", has_result: false }), // kb の結果なしも除く
];
const t = tallyManshu(rows, included);
assert.equal(MANSHU_MIN_PAYOUT, 10000);
assert.deepEqual(t.venues["01"], { races: 4, payoutRaces: 3, manshu: 2 });
assert.deepEqual(t.venues["24"], { races: 1, payoutRaces: 1, manshu: 1 });
assert.deepEqual(t.national, { races: 5, payoutRaces: 4, manshu: 3 });
assert.equal(Object.keys(t.venues).length, 24);
assert.deepEqual(t.venues["12"], { races: 0, payoutRaces: 0, manshu: 0 });

// 1〜24 の外の会場は止める（黙って落とさない）
assert.throws(() => tallyManshu([row("2026-10-01-25-01", 25, 10000)], included), /1〜24 の外/);

// 窓は会場の要約の元（venue-techniques.json）の12か月と同じ物を読む（台本はここから from・to を取る）
const techniques = JSON.parse(fs.readFileSync(new URL(`../../${TECHNIQUES_PATH}`, import.meta.url), "utf8"));
assert.ok(techniques.windows_detail["12m"].from && techniques.windows_detail["12m"].to);
assert.ok(Number.isInteger(techniques.windows_detail["12m"].all.races));

console.log("verify-venue-manshu-count: OK");
