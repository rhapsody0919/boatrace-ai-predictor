#!/usr/bin/env node
/**
 * 走ごとの展示ST と本番ST の取得（src/services/racerQueries8.js の getStRuns、T-24）の振る舞い。偽の Supabase を差して試す（DB 接続なし）。
 * 守ること: 1走1行で古い順・展示ST の無い走は入れない・F の走は本番ST を null にして flying・出走の読みの失敗は throw
 */
import { daysAgo, fakeDb, loadQueries } from "./verifyData/fake-supabase-queries.js";

const { getStRuns, quiet } = await loadQueries("src/services/racerQueries8.js");
quiet();
const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name} ${detail}`);
};
const r1 = `${daysAgo(30)}-06-09`;
const r2 = `${daysAgo(10)}-02-03`;
const r3 = `${daysAgo(5)}-18-12`;
const r4 = `${daysAgo(3)}-12-01`;
const r5 = `${daysAgo(2)}-12-04`;
globalThis.__fakeSb = fakeDb({
  race_entries: [
    { racer_id: 7777, race_id: r2, boat_number: 4 },
    { racer_id: 7777, race_id: r1, boat_number: 1 },
    { racer_id: 7777, race_id: r3, boat_number: 2 },
    { racer_id: 7777, race_id: r4, boat_number: 3 },
    { racer_id: 7777, race_id: r5, boat_number: 5 },
  ],
  exhibition_data: [
    { race_id: r1, boat_number: 1, start_timing: 0.12 },
    { race_id: r2, boat_number: 4, start_timing: "0.08" },
    { race_id: r4, boat_number: 3, start_timing: 0.09, start_flag: "F" },
    { race_id: r5, boat_number: 5, start_timing: 0.11, start_flag: null },
  ],
  race_results: [{ race_id: r1, rank1: 1 }],
  race_start_timings: [
    { race_id: r1, boat_number: 1, start_timing: 0.15, entry_course: 1, finish_mark: null, is_flying: false },
    { race_id: r2, boat_number: 4, start_timing: -0.02, entry_course: 4, finish_mark: "F", is_flying: true },
    { race_id: r3, boat_number: 2, start_timing: 0.1, entry_course: 2, finish_mark: null, is_flying: false },
    { race_id: r4, boat_number: 3, start_timing: 0.13, entry_course: 3, finish_mark: null, is_flying: false },
    { race_id: r5, boat_number: 5, start_timing: 1.0, entry_course: 6, finish_mark: "L", is_flying: false, is_late_start: true },
  ],
});
const st = await getStRuns(7777);
check("展示ST のある走だけ・古い順", st.map((r) => r.raceId).join() === `${r1},${r2},${r4},${r5}`, JSON.stringify(st.map((r) => r.raceId)));
check("展示と本番の値と着順", st[0]?.exhibitionSt === 0.12 && st[0]?.actualSt === 0.15 && st[0]?.flying === false && st[0]?.finishRank === 1, JSON.stringify(st[0]));
check("F は本番 null と flying、展示は数", st[1]?.actualSt === null && st[1]?.flying === true && st[1]?.exhibitionSt === 0.08, JSON.stringify(st[1]));

check("展示の F は展示ST を null にして印（正の数の 0.09 を遅い展示として描かない）", st[2]?.exhibitionSt === null && st[2]?.exhibitionFlag === "F" && st[2]?.actualSt === 0.13, JSON.stringify(st[2]));
check("本番の出遅れは本番ST を null にして L", st[3]?.actualSt === null && st[3]?.actualFlag === "L" && st[3]?.exhibitionSt === 0.11, JSON.stringify(st[3]));
check("本番の F は actualFlag も F", st[1]?.actualFlag === "F");

// 90日より前のレースを開く: 起点はそのレースの日、そのレースより後は読まない
const old1 = `${daysAgo(200)}-06-09`;
const oldRace = `${daysAgo(190)}-06-09`;
const after = `${daysAgo(180)}-06-09`;
globalThis.__fakeSb = fakeDb({
  race_entries: [old1, oldRace, after].map((race_id) => ({ racer_id: 9999, race_id, boat_number: 1 })),
  exhibition_data: [old1, oldRace, after].map((race_id) => ({ race_id, boat_number: 1, start_timing: 0.1 })),
  race_results: [],
  race_start_timings: [],
});
const past = await getStRuns(9999, oldRace);
check("古いレースはそのレースの日から90日", past.map((r) => r.raceId).join() === old1, JSON.stringify(past.map((r) => r.raceId)));

globalThis.__fakeSb = fakeDb({}, { entriesError: "boom-st" });
check("出走の読みの失敗は throw", await getStRuns(8888).then(() => false, (e) => /boom-st/.test(e.message)));

if (failures.length > 0) {
  console.error(`verify-st-runs: NG\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
process.stdout.write("verify-st-runs: OK\n");
