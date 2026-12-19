/**
 * スタートの速さランキングの F の数に、最新の出走表より後の F を足す（P2-a、オーナー決定 2026-12-20「足す」）。
 * 調べ: 出走表の F 数（race_entries.f_count）は、その出走表の時点の今期の本数で、そのレース自身の F を含まない
 * （戸田 2026-09-19 9R で確認）。節の最終日・優勝戦の F は次の節の出走表まで入らないので、
 * 値 = 最新の出走表の行 R の f_count ＋ R 以降（R を含む）の今期の is_flying（run_facts）の件数。DB の変更は要らない。
 *
 * 二重に数えない根拠: race_entries.f_count は発走60分前の race_info（api/cron/race-info.js）が書き、レースの後には
 * 取り直さない（racelist-backfill は 2025-12〜2026-09 の欠けた列だけ）。R より前のレースの F は R の出走表の値に入っている
 * （日をまたいだ分）か、同じ日で入っていない（その場合は数えない側＝過小で、二重にはしない）。
 * 未照合: 期をまたぐ節（5/1・11/1 をまたぐ節で F 数がいつ0に戻るか）。R が前の期（今期の出走表の行が無い）の選手は、
 * 出走表の値を0として今期の F だけを足し、f_count_date は期の始めにする
 */
import { fetchAll } from "./supabaseClient.js";

const CHUNK = 100;

/** race_id の日（YYYY-MM-DD） */
const dayOf = (raceId) => String(raceId).slice(0, 10);

/**
 * @param {Map<number, {f_count: number|null, f_count_date: string|null}>} latestF 最新の出走表の F 数（compute_racer_latest_f）
 * @param {Array<{race_id: string, racer_id: number}>} flyingRuns 今期の is_flying の走（run_facts）
 * @param {Map<number, string>} latestEntryRaceId 選手ごとの最新の出走表（f_count が入った行）の race_id
 * @param {string} periodStart 今期の始めの日（5/1・11/1）
 * @returns {{map: Map<number, {f_count: number|null, f_count_date: string|null}>, added: number}}
 */
export function addFlyingAfterEntry(latestF, flyingRuns, latestEntryRaceId, periodStart) {
  const seen = new Set();
  const byRacer = new Map();
  for (const r of flyingRuns) {
    const key = `${r.race_id}|${r.racer_id}`;
    if (seen.has(key) || dayOf(r.race_id) < periodStart) continue; // era の重複・期より前の走は数えない
    seen.add(key);
    const id = Number(r.racer_id);
    byRacer.set(id, [...(byRacer.get(id) ?? []), String(r.race_id)]);
  }
  const map = new Map(latestF);
  let added = 0;
  for (const [id, races] of byRacer) {
    const row = latestF.get(id);
    if (!row || row.f_count == null) {
      // 今期の出走表の行が無い（R が前の期）。出走表の値を0として、今期の F だけを足す
      map.set(id, { f_count: races.length, f_count_date: periodStart });
      added += races.length;
      continue;
    }
    const entryRaceId = latestEntryRaceId.get(id) ?? String(row.f_count_date); // 無ければ f_count_date の日の頭から
    const after = races.filter((raceId) => raceId >= entryRaceId).length;
    if (after > 0) {
      map.set(id, { ...row, f_count: Number(row.f_count) + after });
      added += after;
    }
  }
  return { map, added };
}

/** 今期の is_flying の走と、その選手たちの最新の出走表の race_id を読み、latestF に足した Map を返す */
export async function adjustLatestFWithFlying(client, latestF, { periodStart }) {
  const flying = await fetchAll(
    "run_facts",
    "race_id, racer_id, boat_number, era",
    (q) => q.eq("is_flying", true).gte("race_id", periodStart).order("race_id").order("boat_number").order("era"),
    { client },
  );
  const ids = [...new Set(flying.map((r) => Number(r.racer_id)).filter(Number.isInteger))];
  const latestEntryRaceId = new Map();
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    const chunkSet = new Set(chunk);
    const minRace = flying.filter((r) => chunkSet.has(Number(r.racer_id))).map((r) => String(r.race_id)).sort()[0];
    // R は F を切ったレースの出走表より後（その出走表にも f_count は入っている）なので、最初の F のレース以降だけ読めば足りる
    const entries = await fetchAll(
      "race_entries",
      "race_id, boat_number, racer_id",
      (q) => q.in("racer_id", chunk).gte("race_id", minRace).not("f_count", "is", null).order("race_id").order("boat_number"),
      { client },
    );
    for (const e of entries) {
      const id = Number(e.racer_id);
      if (!(latestEntryRaceId.get(id) >= e.race_id)) latestEntryRaceId.set(id, String(e.race_id));
    }
  }
  return addFlyingAfterEntry(latestF, flying, latestEntryRaceId, periodStart);
}
