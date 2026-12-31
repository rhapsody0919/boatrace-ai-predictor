/**
 * 出走表の取り直し（段4）の DB の読み書き（job.js が使う）。設計: docs/design/past-data-backfill/weather-racelist-backfill.md §5・§6。
 * 読み取りの失敗は throw（「対象なし」「0件」にしない。ADR-0069）。既存の行が読めなければ書く行を作らない（job.js）。
 */
import { FILL_COLUMNS, RACELIST_BACKFILL_POLICY, RACELIST_BACKFILL_SOURCE as SOURCE, writeColumns } from "./plan.js";

export { setModeOff, upsertProgress } from "../boatcast/oritenBackfillIo.js";

const must = (label, { data, error, count }) => {
  if (error) throw new Error(`${label}: ${error.message}`);
  return count ?? data ?? [];
};
const PAGE = 1000;
// 書かない列だけが欠けたレースは取りに行かない
const NULL_FILTER = writeColumns(RACELIST_BACKFILL_POLICY).map((c) => `${c}.is.null`).join(",");

/** 台帳（backfill_progress）の夜の読み取り。source ごとに作る（段2a の raceresultBackfill/io.js も使う） */
export function progressReads(source) {
  return {
    /** 今夜（nightStart 以降、until より前）に試した台帳の行の数 */
    async countTriedSince(client, nightStart, until = null) {
      let q = client.from("backfill_progress").select("unit_id", { count: "exact", head: true })
        .eq("source", source).gte("last_attempt_at", nightStart);
      if (until) q = q.lt("last_attempt_at", until);
      return must("backfill_progress の夜の数の読み取りに失敗しました", await q);
    },
    /** 前の夜までに retry になった物（新しい日から） */
    async listRetries(client, nightStart, limit) {
      const rows = must("backfill_progress の取り直しの読み取りに失敗しました",
        await client.from("backfill_progress").select("unit_id, attempts").eq("source", source).eq("status", "retry")
          .lt("last_attempt_at", nightStart).order("target_date", { ascending: false }).order("unit_id").limit(Math.min(limit, PAGE)));
      return rows.map((r) => ({ raceId: r.unit_id, prev: r }));
    },
  };
}
export const { countTriedSince, listRetries } = progressReads(SOURCE);

/** その日の欠けのある艇を持つレース（1日の欠けの行は 1000 を越える日があるので range の輪で読む） */
export async function listGapRaceIds(client, date) {
  const ids = new Set();
  for (let from = 0; ; from += PAGE) {
    const rows = must("race_entries の欠けの読み取りに失敗しました",
      await client.from("race_entries").select("race_id").like("race_id", `${date}-%`).or(NULL_FILTER)
        .order("race_id").order("boat_number").range(from, from + PAGE - 1));
    for (const r of rows) ids.add(r.race_id);
    if (rows.length < PAGE) return [...ids].sort();
  }
}

/** その日の出走表のあるレースのうち、札か距離が NULL の物（race_conditions の行が無い物も） */
export async function listConditionGapRaceIds(client, date) {
  const stored = await listStoredRaceIds(client, date);
  const rows = must("race_conditions の欠けの読み取りに失敗しました",
    await client.from("race_conditions").select("race_id, race_labels, race_distance_m").like("race_id", `${date}-%`).order("race_id"));
  const complete = new Set(rows.filter((r) => r.race_labels !== null && r.race_distance_m !== null).map((r) => r.race_id));
  return stored.filter((id) => !complete.has(id));
}

/** 札・距離を NULL の所だけに書く（行が無ければ作る）。NULL の条件は DB 側に掛け、読んだ後に入った値も上書きしない。書いた値の数 */
export async function fillCondition(client, raceId, values) {
  const made = await client.from("race_conditions").upsert([{ race_id: raceId }], { onConflict: "race_id", ignoreDuplicates: true });
  if (made.error) throw new Error(`race_conditions の行の作成に失敗しました: ${made.error.message}`);
  let written = 0;
  for (const [col, value] of Object.entries(values)) {
    written += must("race_conditions の書き込みに失敗しました",
      await client.from("race_conditions").update({ [col]: value }).eq("race_id", raceId).is(col, null).select("race_id")).length;
  }
  return written;
}

/** 1日の対象（台帳に行の無い物）と、欠けのあるレースの数 */
export async function listTargets(client, date) {
  const races = [...new Set([...(await listGapRaceIds(client, date)), ...(await listConditionGapRaceIds(client, date))])].sort();
  const tried = must("backfill_progress の読み取りに失敗しました",
    await client.from("backfill_progress").select("unit_id").eq("source", SOURCE).eq("target_date", date));
  const skip = new Set(tried.map((r) => r.unit_id));
  return { targets: races.filter((id) => !skip.has(id)).map((raceId) => ({ raceId, prev: null })), raceCount: races.length };
}

/** 1レースの今の行（書く行はこの値を持ち回る。読めなければ throw して書かない） */
export async function listExisting(client, raceId) {
  return must("race_entries の読み取りに失敗しました",
    await client.from("race_entries").select(["race_id", "boat_number", ...FILL_COLUMNS].join(", ")).eq("race_id", raceId).order("boat_number"));
}

/** 列の集合を固定した行を1回の upsert で書く（plan.buildFixedFillRows が集合をそろえて作る）。書いた行の数 */
export async function writeFill(client, rows) {
  if (rows.length === 0) return 0;
  const { error } = await client.from("race_entries").upsert(rows, { onConflict: "race_id,boat_number" });
  if (error) throw new Error(`race_entries の書き込みに失敗しました: ${error.message}`);
  return rows.length;
}

/** V0: その日に本体の出走表のあるレース（1号艇の行で数える。1000 行の内） */
export async function listStoredRaceIds(client, date) {
  const rows = must("race_entries の読み取りに失敗しました",
    await client.from("race_entries").select("race_id").like("race_id", `${date}-%`).eq("boat_number", 1).order("race_id"));
  return rows.map((r) => r.race_id);
}

/** V0: 1レースの本体の行（取り直しの4列と参考の勝率・モーター番号） */
export async function listStoredRows(client, raceId) {
  return must("race_entries の読み取りに失敗しました",
    await client.from("race_entries").select(["boat_number", ...FILL_COLUMNS, "win_rate", "motor_number"].join(", ")).eq("race_id", raceId));
}

/** V0: 1レースの本体の札と距離（行が無ければ null） */
export async function listStoredCondition(client, raceId) {
  const { data, error } = await client.from("race_conditions").select("race_labels, race_distance_m, wind_speed, wave_height").eq("race_id", raceId).maybeSingle();
  if (error) throw new Error(`race_conditions の読み取りに失敗しました: ${error.message}`);
  return data ?? null;
}

/** V0: 札の列が NULL でないレース（札なしの対照を選ぶ元。1000 行を越える期間があるので range の輪で読む） */
export async function listLabelRows(client, from, to) {
  const out = [];
  for (let at = 0; ; at += PAGE) {
    const rows = must("race_conditions の札の読み取りに失敗しました",
      await client.from("race_conditions").select("race_id, race_labels").not("race_labels", "is", null)
        .gte("race_id", from).lte("race_id", `${to}-99-99`).order("race_id").range(at, at + PAGE - 1));
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

/** V0: 保存済みの札のどれかを持つレース。1000 行で切れたら数え漏れになるので throw */
export async function listLabeledRaceIds(client, from, to, labels) {
  const rows = must("race_conditions の札の読み取りに失敗しました",
    await client.from("race_conditions").select("race_id").overlaps("race_labels", [...labels])
      .gte("race_id", from).lte("race_id", `${to}-99-99`).order("race_id").limit(PAGE));
  if (rows.length >= PAGE) throw new Error(`札のあるレースが ${PAGE} 行に達しました（期間を分ける）`);
  return rows.map((r) => r.race_id);
}
