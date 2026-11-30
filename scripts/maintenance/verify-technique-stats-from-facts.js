#!/usr/bin/env node
/**
 * 決まり手の前集計（winning_technique_stats・losing_technique_stats）の元を race_facts に替えても、古い読み（race_results）と同じ行が集計に入ることを守る。DB接続は不要。
 *
 * 同じレースから、古い読みの行（古い絞り込み: is_cancelled=false・不成立でない・rank1 と決まり手あり）と、
 * facts の書き手（buildMainRaceFact）が作る行に新しい絞り込み（has_result・不成立でない・technique あり）と
 * techniqueResultsFromFacts を当てた行を作り、一致するかを見る。あわせて、facts が窓を埋めていなければ読まずに throw するか
 */
import {
  techniqueResultsFromFacts,
  fetchTechniqueResultsFromFacts,
} from "../lib/techniqueFacts.js";
import { buildMainRaceFact } from "../lib/raceFactsMain.js";
import { isNoRaceResult } from "../lib/raceOutcomeFilters.js";

const race = (venue, no) => ({
  race_id: `2026-10-01-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`,
  race_date: "2026-10-01",
  venue_code: venue,
  race_number: no,
});
const result = (rank1, winning_technique, race_status = null) => ({
  rank1,
  rank2: rank1 == null ? null : (rank1 % 6) + 1,
  winning_technique,
  race_status,
  is_cancelled: false,
});

// [会場, R, race_results の行（null は行なし）]
const cases = [
  [1, 1, result(1, "逃げ")],
  [1, 2, result(3, "まくり", "normal")],
  [1, 3, result(2, "差し", "partial_refund")],
  [1, 4, result(1, "逃げ", "no_race")],
  [1, 5, result(4, null)],
  [1, 6, null],
  [2, 1, result(5, "抜き")],
  [2, 2, result(1, "恵まれ")],
];

const oldRows = cases
  .filter(
    ([, , r]) =>
      r &&
      !r.is_cancelled &&
      !isNoRaceResult(r) &&
      r.rank1 != null &&
      r.winning_technique != null,
  )
  .map(([v, n, r]) => ({
    race_id: race(v, n).race_id,
    rank1: r.rank1,
    winning_technique: r.winning_technique,
  }));
const newRows = techniqueResultsFromFacts(
  cases
    .map(([v, n, r]) => buildMainRaceFact({ race: race(v, n), result: r }))
    .filter(
      (f) => f.has_result && f.race_status !== "no_race" && f.technique != null,
    ),
);

const fail = (msg) => {
  console.error(`❌ ${msg}`);
  process.exit(1);
};
if (oldRows.length !== 5)
  fail(`古い読みの行の数が想定と違う: ${oldRows.length}（期待 5）`);
if (JSON.stringify(newRows) !== JSON.stringify(oldRows)) {
  console.error(`  古い読み: ${JSON.stringify(oldRows)}`);
  console.error(`  facts: ${JSON.stringify(newRows)}`);
  fail("facts から作った行が古い読みと違う");
}

// 歯止め: races より race_facts が少ない窓では、race_facts の行を読む前に throw する
let readRows = false;
const fakeClient = {
  from: (table) => ({
    select: (_cols, opts) => ({
      gte: async () =>
        opts?.head ? { count: table === "races" ? 10 : 9, error: null } : null,
      range: () => {
        readRows = true;
        throw new Error("読んではいけない");
      },
    }),
  }),
};
let threw = false;
try {
  await fetchTechniqueResultsFromFacts(fakeClient, "2026-09-01");
} catch (e) {
  threw = /窓を埋めていない/.test(e.message);
}
if (!threw || readRows) fail("facts が窓を埋めていないのに読みに進んだ");

console.log(
  "✅ 決まり手の前集計は facts から読んでも古い読みと同じ行（不成立・1着なし・決まり手なし・結果なしを除く）、窓が埋まっていなければ止まる",
);
