/**
 * 結果のページの気象の取り直し（段2a）の DB の読み書き（job.js が使う）。設計: docs/design/past-data-backfill/weather-racelist-backfill.md §5・§6。
 * 読み取りの失敗は throw（「対象なし」「0件」にしない。ADR-0069）。
 */
import { RACERESULT_BACKFILL_SOURCE as SOURCE, needsWeather } from "./plan.js";

export { setModeOff, upsertProgress } from "../boatcast/oritenBackfillIo.js";

const must = (label, { data, error, count }) => {
  if (error) throw new Error(`${label}: ${error.message}`);
  return count ?? data ?? [];
};
const PAGE = 1000;
const MAX_RACES_PER_DAY = 240; // 1日 24会場×12R=288 未満の実数の上限の目安。.in() も 1000 行の内
const WEATHER_COLUMNS = "race_id, wind_direction, wind_speed, temperature";
const STORED_COLUMNS = "weather, wind_direction, wind_speed, wave_height, temperature, water_temperature";

/** 今夜（nightStart 以降、until より前）に試した台帳の行の数 */
export async function countTriedSince(client, nightStart, until = null) {
  let q = client.from("backfill_progress").select("unit_id", { count: "exact", head: true }).eq("source", SOURCE).gte("last_attempt_at", nightStart);
  if (until) q = q.lt("last_attempt_at", until);
  return must("backfill_progress の夜の数の読み取りに失敗しました", await q);
}

/** 前の夜までに retry になった物（新しい日から） */
export async function listRetries(client, nightStart, limit) {
  const rows = must("backfill_progress の取り直しの読み取りに失敗しました",
    await client.from("backfill_progress").select("unit_id, attempts").eq("source", SOURCE).eq("status", "retry")
      .lt("last_attempt_at", nightStart).order("target_date", { ascending: false }).order("unit_id").limit(Math.min(limit, PAGE)));
  return rows.map((r) => ({ raceId: r.unit_id, prev: r }));
}

/** 1日の対象（気象が欠けていて台帳に行の無い物）と、その日の（中止でない）レースの数 */
export async function listTargets(client, date) {
  const races = must("races の読み取りに失敗しました",
    await client.from("races").select("race_id").eq("race_date", date).is("cancellation_status", null).order("race_id").limit(MAX_RACES_PER_DAY));
  const ids = races.map((r) => r.race_id);
  if (ids.length === 0) return { targets: [], raceCount: 0 };
  const [conditions, tried] = await Promise.all([
    client.from("race_conditions").select(WEATHER_COLUMNS).in("race_id", ids),
    client.from("backfill_progress").select("unit_id").eq("source", SOURCE).eq("target_date", date),
  ]);
  const have = new Map(must("race_conditions の読み取りに失敗しました", conditions).map((r) => [r.race_id, r]));
  const skip = new Set(must("backfill_progress の読み取りに失敗しました", tried).map((r) => r.unit_id));
  const targets = ids.filter((id) => needsWeather(have.get(id)) && !skip.has(id)).map((raceId) => ({ raceId, prev: null }));
  return { targets, raceCount: ids.length };
}

/** 書き先の表（race_result_weather、data-gaps の M4）がまだ無いか。無いなら false、ほかの失敗は throw */
export async function hasWeatherTable(client) {
  const { error } = await client.from("race_result_weather").select("race_id").limit(0);
  if (!error) return true;
  // 表が無い: PostgREST は PGRST205「Could not find the table」、直接の接続は 42P01（schemaDetect.js と同じ見方）
  if (["42P01", "PGRST205"].includes(error.code) || /Could not find the table|relation .* does not exist/i.test(error.message ?? "")) return false;
  throw new Error(`race_result_weather の確認に失敗しました: ${error.message}`);
}

/** 1行を書く（再実行で二重にならない） */
export async function writeWeather(client, row) {
  const { error } = await client.from("race_result_weather").upsert(row, { onConflict: "race_id" });
  if (error) throw new Error(`race_result_weather の書き込みに失敗しました: ${error.message}`);
  return 1;
}

/** V0: その日に結果のページ由来の本体の行のあるレース */
export async function listStoredRaceIds(client, date) {
  const rows = must("race_facts の読み取りに失敗しました",
    await client.from("race_facts").select("race_id").eq("era", "main").eq("race_date", date).eq("condition_source", "race_result").order("race_id"));
  return rows.map((r) => r.race_id);
}

/** V0: 1レースの本体の気象の行（無ければ null） */
export async function listStoredRow(client, raceId) {
  const { data, error } = await client.from("race_conditions").select(STORED_COLUMNS).eq("race_id", raceId).maybeSingle();
  if (error) throw new Error(`race_conditions の読み取りに失敗しました: ${error.message}`);
  return data ?? null;
}
