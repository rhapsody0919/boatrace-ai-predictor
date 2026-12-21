/**
 * 直前情報の過去分（段3）の DB の読み書き（job.js が使う）。設計: docs/design/past-data-backfill/beforeinfo-backfill.md §3・§6。
 * 読み取りの失敗は throw（「対象なし」「0件」にしない。ADR-0069）。台帳・kb_archive_extra・off の書き方は段1と同じ関数を使う。
 */
import { BEFOREINFO_BACKFILL_SOURCE as SOURCE } from "./plan.js";

export { setModeOff, upsertProgress, writeKbExtra } from "../boatcast/oritenBackfillIo.js";

const must = (label, { data, error, count }) => {
  if (error) throw new Error(`${label}: ${error.message}`);
  return count ?? data ?? [];
};

/** 今夜（nightStart 以降、until より前）に試した台帳の行の数 */
export async function countTriedSince(client, nightStart, until = null) {
  let q = client.from("backfill_progress").select("unit_id", { count: "exact", head: true })
    .eq("source", SOURCE).gte("last_attempt_at", nightStart);
  if (until) q = q.lt("last_attempt_at", until);
  return must("backfill_progress の夜の数の読み取りに失敗しました", await q);
}

/** 前の夜までに retry になった物（新しい日から。取る順にそろえる） */
export async function listRetries(client, nightStart, limit) {
  const rows = must("backfill_progress の取り直しの読み取りに失敗しました",
    await client.from("backfill_progress").select("unit_id, attempts").eq("source", SOURCE).eq("status", "retry")
      .lt("last_attempt_at", nightStart).order("target_date", { ascending: false }).order("unit_id").limit(Math.min(limit, 1000)));
  return rows.map((r) => ({ raceId: r.unit_id, prev: r }));
}

/** その日の kb の結果のあるレース（race_id の順。1日は約240で 1000 行の上限の内） */
export async function listKbRaces(client, date) {
  const rows = must("race_facts の読み取りに失敗しました",
    await client.from("race_facts").select("race_id").eq("era", "kb").eq("race_date", date).eq("has_result", true).order("race_id"));
  return rows.map((r) => r.race_id);
}

/** 1日の対象（台帳に行の無い物）と、その日のレースの数 */
export async function listTargets(client, date) {
  const races = await listKbRaces(client, date);
  const tried = must("backfill_progress の読み取りに失敗しました",
    await client.from("backfill_progress").select("unit_id").eq("source", SOURCE).eq("target_date", date));
  const skip = new Set(tried.map((r) => r.unit_id));
  return { targets: races.filter((id) => !skip.has(id)).map((raceId) => ({ raceId, prev: null })), raceCount: races.length };
}

/** kb_archive_extra に db-draft §3.2 の列があるか（行を取らない読み取り）。列が無い（42703）なら false、ほかの失敗は throw */
export async function hasBeforeinfoColumns(client) {
  const { error } = await client.from("kb_archive_extra").select("exhibition_course, exhibition_start_timing, is_absent").limit(0);
  if (!error) return true;
  if (error.code === "42703" || /column .* does not exist/i.test(error.message ?? "")) return false;
  throw new Error(`kb_archive_extra の列の確かめに失敗しました: ${error.message}`);
}

/** V0 (a): その日に本体の exhibition_data に行のあるレース（1号艇の行で数える。1000 行の内） */
export async function listStoredRaceIds(client, date) {
  const rows = must("exhibition_data の読み取りに失敗しました",
    await client.from("exhibition_data").select("race_id").like("race_id", `${date}-%`).eq("boat_number", 1).order("race_id"));
  return rows.map((r) => r.race_id);
}

/** V0 (a): 1レースの本体の行（6行まで） */
export async function listStoredRows(client, raceId) {
  return must("exhibition_data の読み取りに失敗しました",
    await client.from("exhibition_data").select("boat_number, exhibition_time, start_timing, start_flag, exhibition_course, tilt, today_weight, adjustment_weight, propeller_change, parts_changed, is_absent").eq("race_id", raceId));
}

/** V0 (b): 1レースの K の値（展示タイム・登番・本番の進入・B の体重・着の生の表記） */
export async function listKbBoats(client, raceId) {
  return must("kb_archive_boats の読み取りに失敗しました",
    await client.from("kb_archive_boats").select("boat_number, racer_id, exhibition_time, course, weight, finish_raw").eq("race_id", raceId));
}
