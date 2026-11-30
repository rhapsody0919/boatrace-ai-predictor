#!/usr/bin/env node
/**
 * 会場別1号艇勝率（venues.avg_first_win_rate）の元を race_facts に替えても、古い読み（races と race_results）と同じ値になることを守る。DB接続は不要。
 *
 * 同じレースの行から、古い読みの形と、facts の書き手（raceFactsMain.js の buildMainRaceFact）が作る行の両方を作り、
 * aggregateFirstWinRate の結果が一致するかを見る。境目: 不成立・rank1 NULL・結果の行なし・返還・1着が1号艇以外
 */
import {
  aggregateFirstWinRate,
  firstWinRacesFromFacts,
} from "../lib/venueFirstWinRate.js";
import { assertFactsCoverWindow } from "../lib/factsWindowGuard.js";
import { buildMainRaceFact } from "../lib/raceFactsMain.js";

const race = (venue, no) => ({
  race_id: `2026-10-01-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`,
  race_date: "2026-10-01",
  venue_code: venue,
  race_number: no,
});
const result = (rank1, race_status = null) => ({
  rank1,
  rank2: rank1 == null ? null : (rank1 % 6) + 1,
  rank3: rank1 == null ? null : ((rank1 + 1) % 6) + 1,
  race_status,
});

// [会場, R, race_results の行（null は行なし）]
const cases = [
  [1, 1, result(1)],
  [1, 2, result(3, "normal")],
  [1, 3, result(1, "partial_refund")],
  [1, 4, result(1, "no_race")],
  [1, 5, result(null)],
  [1, 6, null],
  [2, 1, result(2)],
  [2, 2, result(1)],
  [3, 1, result(null, "no_race")],
];

const oldShape = cases.map(([v, n, r]) => ({
  venue_code: race(v, n).venue_code,
  race_results:
    r == null ? [] : [{ rank1: r.rank1, race_status: r.race_status }],
}));
const factsShape = cases.map(([v, n, r]) =>
  buildMainRaceFact({ race: race(v, n), result: r }),
);

const before = Object.fromEntries(aggregateFirstWinRate(oldShape));
const after = Object.fromEntries(
  aggregateFirstWinRate(firstWinRacesFromFacts(factsShape)),
);
const expected = {
  1: { raceCount: 3, firstWins: 2 },
  2: { raceCount: 2, firstWins: 1 },
};

const fail = (msg, got) => {
  console.error(`❌ ${msg}`);
  console.error(`  期待: ${JSON.stringify(expected)}`);
  console.error(`  実際: ${JSON.stringify(got)}`);
  process.exit(1);
};
if (JSON.stringify(before) !== JSON.stringify(expected))
  fail("古い読みの数え方が想定と違う", before);
if (JSON.stringify(after) !== JSON.stringify(before))
  fail("facts から数えた値が古い読みと違う", after);
// 歯止め: facts が races より少ない・0件・件数が読めないときは throw、そろえば通す
const throws = (counts) => {
  try {
    assertFactsCoverWindow({ since: "2026-09-01", ...counts });
    return false;
  } catch {
    return true;
  }
};
const guardCases = [
  [{ racesCount: 100, factsCount: 100 }, false],
  [{ racesCount: 100, factsCount: 99 }, true],
  [{ racesCount: 0, factsCount: 0 }, true],
  [{ racesCount: 100, factsCount: null }, true],
];
for (const [counts, want] of guardCases) {
  if (throws(counts) !== want) {
    console.error(
      `❌ facts の歯止めが違う: ${JSON.stringify(counts)} で throw=${!want} になった`,
    );
    process.exit(1);
  }
}
console.log(
  "✅ 1号艇勝率は facts から数えても古い読みと同じ（不成立・rank1 NULL・結果なしを除き、返還は数える）",
);
