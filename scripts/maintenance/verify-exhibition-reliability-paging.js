#!/usr/bin/env node
/**
 * 6艇ぶんの「展示と本番の合い方」の取得（getExhibitionReliabilityRuns）が、1000行を超える読みで1行も落とさないことを守る。
 * 本番では6人が90日で走ったレースの全艇ぶんの展示が1000行を超えるのが普通（6人×60走×6艇=2160行）。Supabase は1000行で黙って切るので、
 * race_id の in() を分けて .range() でめくる（fetchAllByIn）輪が全部の行を集めること（ADR・AGENTS の落とし穴）を、偽の DB で確かめる。
 * 守ること: 6選手×60走（360レース・展示2160行・結果と本番STも同数）で、選手ごとの走が60本ずつ・全ての走に展示順位と着順がある
 */
import { daysAgo, fakeDb, loadQueries } from "./verifyData/fake-supabase-queries.js";

const { getExhibitionReliabilityRuns, quiet } = await loadQueries("src/services/racerQueries10.js");
quiet();
const racerIds = [101, 102, 103, 104, 105, 106];
const boats = [1, 2, 3, 4, 5, 6];
// 選手 i は会場 i+1 で、30日×2レースを1号艇で走る（他の5艇は他の選手でない艇）
const raceIdsOf = (i) => Array.from({ length: 60 }, (_, k) => `${daysAgo(1 + (k % 30))}-0${i + 1}-0${1 + Math.floor(k / 30)}`);
const raceIds = racerIds.flatMap((_, i) => raceIdsOf(i));
globalThis.__fakeSb = fakeDb({
  race_entries: racerIds.flatMap((id, i) => raceIdsOf(i).map((race_id) => ({ racer_id: id, race_id, boat_number: 1 }))),
  exhibition_data: raceIds.flatMap((race_id) => boats.map((b) => ({ race_id, boat_number: b, exhibition_time: 6.7 + b / 100, start_timing: 0.1, start_flag: null }))),
  race_results: raceIds.map((race_id) => ({ race_id, rank1: 1, rank2: 2, rank3: 3, rank4: 4, rank5: 5, rank6: 6 })),
  race_start_timings: raceIds.flatMap((race_id) => boats.map((b) => ({ race_id, boat_number: b, start_timing: "0.12", entry_course: b, finish_mark: String(b), is_flying: false }))),
});
const runs = await getExhibitionReliabilityRuns(racerIds);
const failures = [];
for (const id of racerIds) {
  const rs = runs.get(id) ?? [];
  if (rs.length !== 60) failures.push(`選手 ${id} の走が ${rs.length} 本（期待 60）`);
  if (rs.some((r) => r.exhibitionRank !== 1 || r.finishRank !== 1 || r.startTiming == null)) failures.push(`選手 ${id} に展示順位・着順・本番ST の欠けがある（1000行を超える読みで行が落ちた）`);
}
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("OK: 1000行を超える6選手の取得で全部の行が揃う");
