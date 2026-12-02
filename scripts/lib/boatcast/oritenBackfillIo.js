/**
 * オリジナル展示の過去分（段1）の DB の読み書き（oritenBackfillJob.js が使う）。設計: docs/design/past-data-backfill/oriten-backfill.md §3・§4。
 * 読み取りの失敗は throw（「対象なし」「0件」にしない。ADR-0069）。
 */
import { ORITEN_BACKFILL_SOURCE as SOURCE, venuePublishedOn } from "./oritenBackfillPlan.js";
import { isPublicVenue, venueOfRaceId } from "./publicMap.js";
import { MAIN_TABLES_START } from "../kbArchiveBoundary.js";
import { fetchAll } from "../supabaseClient.js";

const must = (label, { data, error, count }) => {
  if (error) throw new Error(`${label}: ${error.message}`);
  return count ?? data ?? [];
};

/** 今夜（nightStart 以降）に試した台帳の行の数 */
export async function countTriedSince(client, nightStart, until = null) {
  let q = client.from("backfill_progress").select("unit_id", { count: "exact", head: true })
    .eq("source", SOURCE).gte("last_attempt_at", nightStart);
  if (until) q = q.lt("last_attempt_at", until);
  return must("backfill_progress の夜の数の読み取りに失敗しました", await q);
}

/** 前の夜までに 403 で retry になった物（古い日から） */
export async function listRetries(client, nightStart, limit) {
  const rows = must(
    "backfill_progress の取り直しの読み取りに失敗しました",
    await client.from("backfill_progress").select("unit_id, attempts")
      .eq("source", SOURCE).eq("status", "retry").lt("last_attempt_at", nightStart)
      .order("target_date").order("unit_id").limit(limit),
  );
  return rows.map((r) => ({ raceId: r.unit_id, prev: r }));
}

/**
 * 1日の対象と、その日の race_facts の結果のあるレースの数（kb の期間で0件なら呼び出し側が知らせる）。
 * 対象は race_facts の has_result、公開の会場（その日に出していた会場。venuePublishedOn）、台帳に行の無い物、main 層は本体に行の無い物か NULL の値のある物）。race_id の順。
 * 1日は約180レースで 1000 行の上限の内。
 */
export async function listTargets(client, date) {
  const races = must(
    "race_facts の読み取りに失敗しました",
    await client.from("race_facts").select("race_id").eq("race_date", date).eq("has_result", true).order("race_id"),
  );
  const tried = must(
    "backfill_progress の読み取りに失敗しました",
    await client.from("backfill_progress").select("unit_id").eq("source", SOURCE).eq("target_date", date),
  );
  const skip = new Set(tried.map((r) => r.unit_id));
  if (date >= MAIN_TABLES_START) {
    const have = must(
      "race_original_exhibition の読み取りに失敗しました",
      await client.from("race_original_exhibition").select("race_id").like("race_id", `${date}-%`),
    );
    // 本体に行があっても、NULL の値が1つでもあるレースは取り直す（定時の取得が値の埋まる前の版を保存していることがある。設計 §3）
    const withNull = new Set((await listNullValueRows(client, date)).map((r) => r.race_id));
    for (const r of have) if (!withNull.has(r.race_id)) skip.add(r.race_id);
  }
  const targets = races
    .map((r) => r.race_id)
    .filter((id) => !skip.has(id) && isPublicVenue(venueOfRaceId(id)) && venuePublishedOn(venueOfRaceId(id), date))
    .map((raceId) => ({ raceId, prev: null }));
  return { targets, raceCount: races.length };
}

/** その日の本体の NULL の値の行（1日で1000行を超えうるので fetchAll の輪で、主キーの順） */
async function listNullValueRows(client, date) {
  return fetchAll("race_original_exhibition_values", "race_id, boat_number, kind", (q) =>
    q.like("race_id", `${date}-%`).is("value", null).order("race_id").order("boat_number").order("kind"), { client });
}

/**
 * kb_archive_extra に元の情報の列（db-draft.md §3.1 の案、source_last_modified ほか）があるか。行を取らない読み取り。
 * 列が無い（42703）なら false、ほかの失敗は throw（分からないまま書かない）
 */
export async function hasMetaColumns(client) {
  const { error } = await client.from("kb_archive_extra").select("source_last_modified, content_hash, parser_version").limit(0);
  if (!error) return true;
  if (error.code === "42703" || /column .* does not exist/i.test(error.message ?? "")) return false;
  throw new Error(`kb_archive_extra の列の確かめに失敗しました: ${error.message}`);
}

/** 台帳の1行（全ての行が同じ列） */
export async function upsertProgress(client, row) {
  const { error } = await client.from("backfill_progress").upsert(row, { onConflict: "source,unit_id" });
  if (error) throw new Error(`backfill_progress の書き込みに失敗しました: ${error.message}`);
}

/** kb_archive_extra へ、レースの行と艇の行を別々の upsert で書く（キーの集合を混ぜない）。書いた行の数 */
export async function writeKbExtra(client, { race, boats }) {
  const opts = { onConflict: "race_id,boat_number,source" };
  for (const rows of [[race], boats]) {
    if (rows.length === 0) continue;
    const { error } = await client.from("kb_archive_extra").upsert(rows, opts);
    if (error) throw new Error(`kb_archive_extra の書き込みに失敗しました: ${error.message}`);
  }
  return 1 + boats.length;
}

/** ジョブ自身を off にする（再開はオーナー）。理由は last_error に残す */
export async function setModeOff(client, job, reason) {
  const { error } = await client.from("scrape_job_state")
    .update({ mode: "off", last_error: `self_off: ${reason}`.slice(0, 500) }).eq("job", job);
  if (error) throw new Error(`${job} を off にできませんでした（${reason}）: ${error.message}`);
}

/** V0: 定時の取得で本体に保存したその日のレース（content_hash・parser_version・計測状態・項目名つき）。race_id の順。1日は1000行の内 */
export async function listStoredOriten(client, date) {
  return must(
    "race_original_exhibition の読み取りに失敗しました",
    await client.from("race_original_exhibition").select("race_id, content_hash, parser_version, measure_status, item_labels")
      .like("race_id", `${date}-%`).order("race_id"),
  );
}

/** V0: 選んだレース（1日に最大5）の保存の値（艇×項目）。5×18 行で1000行の内 */
export async function listStoredValues(client, raceIds) {
  return must(
    "race_original_exhibition_values の読み取りに失敗しました",
    await client.from("race_original_exhibition_values").select("race_id, boat_number, kind, value").in("race_id", raceIds),
  );
}
