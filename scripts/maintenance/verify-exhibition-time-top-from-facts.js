#!/usr/bin/env node
/**
 * 展示1位の前集計（exhibition_time_top_stats）の元を run_facts・race_facts に替えても、古い読み（exhibition_data・race_results）と同じ値になることを守る。DB接続は不要。
 *
 * 同じレースから、古い読みの行（展示タイムのある艇／is_cancelled=false・不成立でない・rank1 あり）と、facts の書き手
 * （buildMainRaceFact・buildMainRunFacts）が作る行に新しい読みの絞り込みを当てた行を作り、aggregateExhibitionTimeTop の
 * 出す行が一致するかを見る。あわせて、race_facts か run_facts が窓を埋めていなければ読まずに throw するか、読みの条件が付いているか
 */
import { rank1RowsFromFacts, fetchExhibitionTopInputsFromFacts } from "../lib/exhibitionTopFacts.js";
import { buildMainRaceFact, buildMainRunFacts } from "../lib/raceFactsMain.js";
import { isNoRaceResult } from "../lib/raceOutcomeFilters.js";
import { aggregateExhibitionTimeTop } from "../daily/update-exhibition-time-top-stats.js";

const fail = (msg) => {
  console.error(`❌ ${msg}`);
  process.exit(1);
};
const race = (venue, no) => ({
  race_id: `2026-10-01-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`,
  race_date: "2026-10-01",
  venue_code: venue,
  race_number: no,
});
const result = (rank1, race_status = null) => ({ rank1, rank2: rank1 == null ? null : (rank1 % 6) + 1, race_status, is_cancelled: false });

// [会場, R, 艇ごとの展示タイム（null は展示なし）, race_results の行（null は行なし）]
const cases = [
  [1, 1, [6.7, 6.8, 6.9, 6.75, 6.85, 6.95], result(1)], // 最速が1着
  [1, 2, [6.8, 6.7, 6.9, 6.75, 6.85, 6.95], result(3, "normal")], // 最速が負け
  [1, 3, [6.7, 6.7, 6.9, 6.75, 6.85, 6.95], result(1)], // 同タイムの最速は数えない
  [1, 4, [6.7, 6.8, 6.9, 6.75, 6.85, 6.95], result(1, "no_race")], // 不成立: 展示は数え、1着は数えない
  [1, 5, [6.8, null, 6.7, null, 6.85, 6.95], result(3, "partial_refund")], // 展示なしの艇は分母に入れない
  [1, 6, [6.7, 6.8, 6.9, 6.75, 6.85, 6.95], null], // 結果なし
  [2, 1, [null, null, null, null, null, null], result(2)], // 展示が全部なし
  [2, 2, [6.9, 6.8, 6.7, 6.75, 6.85, 6.95], result(3)],
];

const oldExhibition = cases.flatMap(([v, n, times]) =>
  times.flatMap((t, i) => (t == null ? [] : [{ race_id: race(v, n).race_id, boat_number: i + 1, exhibition_time: t }])),
);
const oldResults = cases
  .filter(([, , , r]) => r && !r.is_cancelled && !isNoRaceResult(r) && r.rank1 != null)
  .map(([v, n, , r]) => ({ race_id: race(v, n).race_id, rank1: r.rank1 }));

const newExhibition = cases
  .flatMap(([v, n, times, r]) =>
    buildMainRunFacts(
      race(v, n),
      times.map((_, i) => ({ race_id: race(v, n).race_id, boat_number: i + 1, racer_id: 4000 + i })),
      { result: r, exhibitions: times.map((t, i) => ({ boat_number: i + 1, exhibition_time: t })) },
    ),
  )
  .filter((f) => f.exhibition_time != null)
  .map((f) => ({ race_id: f.race_id, boat_number: f.boat_number, exhibition_time: f.exhibition_time }));
const newResults = rank1RowsFromFacts(
  cases
    .map(([v, n, , r]) => buildMainRaceFact({ race: race(v, n), result: r }))
    .filter((f) => f.has_result && f.race_status !== "no_race"),
);

const today = "2026-10-02";
const oldOut = aggregateExhibitionTimeTop(oldExhibition, oldResults, { today });
const newOut = aggregateExhibitionTimeTop(newExhibition, newResults, { today });
if (oldOut.length !== 12) fail(`古い読みの集計の行の数が想定と違う: ${oldOut.length}（期待 12）`);
if (JSON.stringify(newOut) !== JSON.stringify(oldOut)) {
  console.error(`  古い読み: ${JSON.stringify(oldOut)}`);
  console.error(`  facts: ${JSON.stringify(newOut)}`);
  fail("facts から集計した展示1位の行が古い読みと違う");
}

// 歯止め: races より race_facts が少ない窓では、行を読む前に throw する
let readRows = false;
const shortClient = {
  from: (table) => ({
    select: (_cols, opts) => ({
      gte: async () => (opts?.head ? { count: table === "races" ? 10 : 9, error: null } : null),
      range: () => {
        readRows = true;
        throw new Error("読んではいけない");
      },
    }),
  }),
};
let threw = false;
try {
  await fetchExhibitionTopInputsFromFacts(shortClient, "2026-09-01");
} catch (e) {
  threw = /窓を埋めていない/.test(e.message);
}
if (!threw || readRows) fail("facts が窓を埋めていないのに読みに進んだ");

// 歯止め: race_facts はそろっても、run_facts が race_entries より少ない窓（run_facts の書きだけ落ちた）では読む前に throw する
const COUNTS = { races: 10, race_facts: 10, race_entries: 60, run_facts: 59 };
const runShortClient = {
  from: (table) => ({
    select: (_cols, opts) => ({
      gte: async () => (opts?.head ? { count: COUNTS[table], error: null } : null),
      range: () => {
        readRows = true;
        throw new Error("読んではいけない");
      },
    }),
  }),
};
threw = false;
try {
  await fetchExhibitionTopInputsFromFacts(runShortClient, "2026-09-01");
} catch (e) {
  threw = /run_facts が窓を埋めていない/.test(e.message);
}
if (!threw || readRows) fail("run_facts が窓を埋めていないのに読みに進んだ");

// 読みの条件: 実際に組み立てる問い合わせを記録し、古い読みと同じ絞り込み（窓・展示タイムあり・1着あり・不成立を外す）と並びを持つか
const calls = [];
const recorder = (table) => {
  const q = {
    select: (cols, opts) => (calls.push([table, "select", cols, opts?.head ?? false]), q),
    range: () => q,
    eq: (...a) => (calls.push([table, "eq", ...a]), q),
    or: (...a) => (calls.push([table, "or", ...a]), q),
    not: (...a) => (calls.push([table, "not", ...a]), q),
    gte: (...a) => (calls.push([table, "gte", ...a]), q),
    order: (...a) => (calls.push([table, "order", ...a]), q),
    then: (resolve) =>
      resolve(
        calls.at(-1)?.[1] === "gte" && calls.at(-2)?.[3] === true
          ? { count: 3, data: null, error: null }
          : table === "run_facts"
            ? { data: [{ race_id: "2026-10-01-01-01", boat_number: 2, exhibition_time: 6.7 }], error: null }
            : { data: [{ race_id: "2026-10-01-01-01", finish_order: [2, 1, 3, 4, 5, 6] }], error: null },
      ),
  };
  return q;
};
const got = await fetchExhibitionTopInputsFromFacts({ from: recorder }, "2026-09-01");
const has = (...want) => calls.some((c) => JSON.stringify(c.slice(0, want.length)) === JSON.stringify(want));
const wants = [
  ["run_facts", "gte", "race_id", "2026-09-01"],
  ["run_facts", "not", "exhibition_time", "is", null],
  ["run_facts", "order", "race_id"],
  ["run_facts", "order", "boat_number"],
  ["race_facts", "eq", "has_result", true],
  ["race_facts", "or", "race_status.is.null,race_status.neq.no_race"],
  ["race_facts", "gte", "race_id", "2026-09-01"],
  ["race_facts", "order", "race_id"],
];
for (const w of wants) if (!has(...w)) fail(`読みの条件が欠けた: ${JSON.stringify(w)}`);
if (
  JSON.stringify(got) !==
  JSON.stringify({
    exhibitionRows: [{ race_id: "2026-10-01-01-01", boat_number: 2, exhibition_time: 6.7 }],
    raceResults: [{ race_id: "2026-10-01-01-01", rank1: 2 }],
  })
)
  fail(`読んだ行の詰め替えが違う: ${JSON.stringify(got)}`);

console.log("✅ 展示1位の前集計は facts から読んでも古い読みと同じ値（不成立は展示だけ数える・同タイムの最速・展示なしの艇・結果なし）、窓が埋まっていなければ（race_facts・run_facts のどちらでも）止まる");
