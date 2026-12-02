#!/usr/bin/env node
/**
 * 走ごとの展示タイムの取得（src/services/racerQueries8.js の getExhibitionTimeRuns、T-27）の振る舞い。偽の Supabase を差して試す（DB 接続なし）。
 * 守ること: 1走1行で古い順・展示タイムの無い走は入れない・着順と進入をその艇の行から引く・出走の読みの失敗は throw（データなしにしない）
 */
import { daysAgo, fakeDb, loadQueries } from "./verifyData/fake-supabase-queries.js";

const { getExhibitionTimeRuns, quiet } = await loadQueries("src/services/racerQueries8.js");
quiet();
const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name} ${detail}`);
};
const r1 = `${daysAgo(30)}-06-09`;
const r2 = `${daysAgo(10)}-02-03`;
const r3 = `${daysAgo(5)}-18-12`;
globalThis.__fakeSb = fakeDb({
  race_entries: [
    { racer_id: 4444, race_id: r2, boat_number: 4 },
    { racer_id: 4444, race_id: r1, boat_number: 1 },
    { racer_id: 4444, race_id: r3, boat_number: 2 },
    { racer_id: 9999, race_id: r1, boat_number: 2 },
  ],
  exhibition_data: [
    { race_id: r1, boat_number: 1, exhibition_time: 6.71 },
    { race_id: r1, boat_number: 2, exhibition_time: 6.6 },
    { race_id: r2, boat_number: 4, exhibition_time: "6.85" },
  ],
  race_results: [{ race_id: r1, rank1: 2, rank2: 3, rank3: 1 }],
  race_start_timings: [
    { race_id: r1, boat_number: 1, start_timing: "0.14", entry_course: 2, finish_mark: "3", is_flying: false },
    { race_id: r1, boat_number: 2, entry_course: 1, finish_mark: "1", is_flying: false },
  ],
});
const runs = await getExhibitionTimeRuns(4444);
check("展示タイムのある走だけ・古い順", runs.map((r) => r.raceId).join() === `${r1},${r2}`, JSON.stringify(runs.map((r) => r.raceId)));
check("展示タイムは数", runs[1]?.exhibitionTime === 6.85, String(runs[1]?.exhibitionTime));
check("その艇の着順と進入", runs[0]?.finishRank === 3 && runs[0]?.entryCourse === 2, JSON.stringify(runs[0]));
check("押した枠の本番ST", runs[0]?.startTiming === 0.14 && runs[1]?.startTiming === null, JSON.stringify(runs.map((r) => r.startTiming)));
check("会場と R", runs[0]?.venueCode === 6 && runs[0]?.raceNo === 9, JSON.stringify(runs[0]));
check("結果の無い走は着順 null", runs[1]?.finishRank === null);

globalThis.__fakeSb = fakeDb({}, { entriesError: "boom" });
check("出走の読みの失敗は throw", await getExhibitionTimeRuns(5555).then(() => false, (e) => /boom/.test(e.message)));

globalThis.__fakeSb = fakeDb({ race_entries: [] });
check("走が無ければ空", (await getExhibitionTimeRuns(6666)).length === 0);

if (failures.length > 0) {
  console.error(`verify-exhibition-time-runs: NG\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
process.stdout.write("verify-exhibition-time-runs: OK\n");
