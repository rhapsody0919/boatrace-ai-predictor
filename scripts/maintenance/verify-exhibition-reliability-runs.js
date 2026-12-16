#!/usr/bin/env node
/**
 * 6艇ぶんの展示と本番の合い方の取得（src/services/racerQueries10.js の getExhibitionReliabilityRuns）の振る舞い。偽の Supabase を差して試す（DB 接続なし）。
 * 守ること: 選手ごとに古い順の走・展示のレース内順位を同じレースの全艇の展示タイムで付ける（他の選手の艇も含めて）・
 * 本番の F の走と展示の F の走は ST を null・欠場の走は着順なし・出走の読みの失敗は throw
 */
import { daysAgo, fakeDb, loadQueries } from "./verifyData/fake-supabase-queries.js";

const { getExhibitionReliabilityRuns, quiet } = await loadQueries("src/services/racerQueries10.js");
quiet();
const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name} ${detail}`);
};
const r1 = `${daysAgo(30)}-06-09`;
const r2 = `${daysAgo(10)}-02-03`;
const boats = [1, 2, 3, 4, 5, 6];
const times = { 1: 6.77, 2: 6.8, 3: 6.74, 4: 6.8, 5: 6.71, 6: 6.86 };
globalThis.__fakeSb = fakeDb({
  race_entries: [
    { racer_id: 4444, race_id: r2, boat_number: 4 },
    { racer_id: 4444, race_id: r1, boat_number: 1 },
    { racer_id: 5555, race_id: r1, boat_number: 6 },
    { racer_id: 9999, race_id: r1, boat_number: 2 },
  ],
  exhibition_data: [
    ...boats.map((b) => ({ race_id: r1, boat_number: b, exhibition_time: times[b], start_timing: 0.1 + b / 100, start_flag: b === 6 ? "F" : null })),
    ...boats.map((b) => ({ race_id: r2, boat_number: b, exhibition_time: b === 4 ? 6.7 : 6.9 + b / 100, start_timing: 0.15, start_flag: null })),
  ],
  race_results: [{ race_id: r1, rank1: 5, rank2: 1, rank3: 3, rank4: 2, rank5: 4, rank6: 6 }],
  race_start_timings: [
    { race_id: r1, boat_number: 1, start_timing: "0.14", entry_course: 1, finish_mark: "2", is_flying: false },
    { race_id: r1, boat_number: 6, start_timing: "0.02", entry_course: 6, finish_mark: "6", is_flying: true },
  ],
});
const runs = await getExhibitionReliabilityRuns([5555, 4444, 4444]);
const a = runs.get(4444) ?? [];
const b = runs.get(5555) ?? [];
check("選手ごとの走・古い順", a.map((r) => r.raceId).join() === `${r1},${r2}` && b.length === 1, JSON.stringify(runs.get(4444)));
check("展示順位は同じレースの全艇で付ける（1号艇 6.77 は 5号艇 6.71・3号艇 6.74 に次ぐ3位）", a[0]?.exhibitionRank === 3, String(a[0]?.exhibitionRank));
check("同タイムは同順位（2号艇・4号艇 6.8 は4位）と最下位は6位", b[0]?.exhibitionRank === 6, String(b[0]?.exhibitionRank));
check("着順を結果から引く", a[0]?.finishRank === 2 && a[1]?.finishRank === null, JSON.stringify(a.map((r) => r.finishRank)));
check("本番の F の走は本番STを null・展示の F も null", b[0]?.startTiming === null && b[0]?.exhibitionSt === null, JSON.stringify(b[0]));
check("F でない走の ST は数", a[0]?.startTiming === 0.14 && a[0]?.exhibitionSt === 0.11, JSON.stringify(a[0]));
check("選手の無い入力は空の Map", (await getExhibitionReliabilityRuns([])).size === 0);
globalThis.__fakeSb = fakeDb({ race_entries: [] });
const none = await getExhibitionReliabilityRuns([7777, 8888]);
check("走の無い選手は空の配列", none.get(7777)?.length === 0 && none.get(8888)?.length === 0);

if (failures.length > 0) {
  console.error(`verify-exhibition-reliability-runs: NG（${failures.length} 件）`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("verify-exhibition-reliability-runs: OK");
