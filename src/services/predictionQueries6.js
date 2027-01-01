/**
 * 展示の後に計算し直した AI 予想（outer_alert_live、ADR-0117）の取得。締切の前に行が増えるのでキャッシュしない。
 * anon に開ける列は docs/design/outer-alert-live-screen/db-draft.md と合わせる（列を足すと権限の前に落ちる）。
 * 読み取りの失敗は投げる。呼ぶのは旗（isOuterAlertLiveEnabled）が入っている時だけ。
 */
import { supabase } from "./supabaseClient.js";
import { clearCache, fetchAllByIn } from "./core.js";
import { finishMapOf } from "./predictionQueries5.js";
import { liveDayOf, liveOnlyItems } from "../pure/outerAlertLiveDay.js";
import { isRaceCancelled } from "../utils/raceCancellation.js";
import { normalizeRacerName } from "../utils/digestMetrics.js";

// 1日のレースは全国で多くて約200R。1000行で黙って切れたら投げる
const DAY_ROW_CAP = 1000;

/** 1レースの展示後の行。まだ無ければ null */
export async function getOuterAlertLive(raceId) {
  const { data } = await supabase
    .from("outer_alert_live")
    .select("race_id, racer_ids, p_win, p_top2, p_top3, p_trifecta, x_late, wx_src, live_model_version")
    .eq("race_id", raceId)
    .maybeSingle();
  return data ?? null;
}

async function fetchDay(table, columns, date) {
  const { data } = await supabase.from(table).select(columns).eq("race_date", date).order("race_id");
  if ((data ?? []).length >= DAY_ROW_CAP) throw new Error(`${table}(${date}) が ${DAY_ROW_CAP} 行に届いた`);
  return data ?? [];
}

/** 展示後の値が届いた時、展示後のカードが使う控えを捨てる（展示の前の体重だけの行が残らないように） */
export function dropExhibitionCardCache(raceId) {
  for (const key of ["race-exhibition-basics", "race-motor-maintenance-v4", "original-exhibition"]) clearCache(`${key}-${raceId}`);
}

const NO_INFO = () => ({ races: new Map(), absent: new Set(), entries: new Map(), finish: new Map() });

/** 展示後だけの艇のレースの情報・欠場・選手名・着 */
async function fetchRaceInfo(raceIds, { names: withNames = true } = {}) {
  if (raceIds.length === 0) return NO_INFO();
  const [races, timings, entries, results] = await Promise.all([
    fetchAllByIn("races", "race_id, venue_code, race_number, start_time, cancellation_status", "race_id", raceIds),
    fetchAllByIn("race_start_timings", "race_id, boat_number, finish_mark", "race_id", raceIds),
    withNames ? fetchAllByIn("race_entries", "race_id, boat_number, player_name, grade", "race_id", raceIds) : [],
    fetchAllByIn("race_results", "race_id, rank1, rank2, rank3, rank4, rank5, rank6", "race_id", raceIds),
  ]);
  const names = new Map();
  for (const e of entries) {
    if (!names.has(e.race_id)) names.set(e.race_id, new Map());
    names.get(e.race_id).set(e.boat_number, { name: normalizeRacerName(e.player_name), grade: e.grade });
  }
  const finish = finishMapOf(results);
  return {
    finish,
    races: new Map(
      races.map((r) => [r.race_id, { ...r, cancelled: isRaceCancelled({ cancellationStatus: r.cancellation_status, result: finish.has(r.race_id) ? { rank1: 1 } : null }) }]),
    ),
    absent: new Set(timings.filter((t) => t.finish_mark === "欠").map((t) => t.race_id)),
    entries: names,
  };
}

/** 欠場の艇がいるレース（直前情報の欠場の印は締切の前に分かる）。展示後の値は使わず（レース詳細と同じ）、行には計算なしと書く */
async function fetchAbsentRaces(raceIds) {
  const absent = new Map();
  if (raceIds.length === 0) return absent;
  const rows = await fetchAllByIn("exhibition_data", "race_id, boat_number, is_absent", "race_id", raceIds);
  for (const r of rows.filter((row) => row.is_absent === true).sort((a, b) => a.boat_number - b.boat_number)) {
    absent.set(r.race_id, [...(absent.get(r.race_id) ?? []), r.boat_number]);
  }
  return absent;
}

/**
 * その日の一覧の展示後の印と、展示後だけの項目
 * detail が false（トップ）は、選手名を読まない（件数は /today と同じく中止と欠場を引く）
 * @returns {Promise<{on: Map<string, boolean>, versions: Map<string, string>, liveOnlyCount: number, items: object[], entries: Map, finish: Map}>}
 */
export async function getOuterAlertLiveDay(date, { detail = true } = {}) {
  const [predictions, fetched] = await Promise.all([
    fetchDay("outer_alert_predictions", "race_id, racer_ids, p_top3_rookie, alert5_band, alert6_band", date),
    fetchDay("outer_alert_live", "race_id, racer_ids, p_top3, live_model_version", date),
  ]);
  const alerted = predictions.filter((r) => r.alert5_band != null || r.alert6_band != null);
  const noCalc = await fetchAbsentRaces([...new Set([...alerted, ...fetched].map((r) => r.race_id))]);
  const liveRows = fetched.filter((r) => !noCalc.has(r.race_id));
  const { on, liveOnly } = liveDayOf(predictions, liveRows);
  const versions = new Map(liveRows.map((r) => [r.race_id, r.live_model_version]));
  const info = await fetchRaceInfo([...new Set(liveOnly.map((a) => a.race_id))], { names: detail });
  const items = liveOnlyItems(liveOnly, info.races, info.absent);
  return { on, noCalc, versions, liveOnlyCount: items.length, items, entries: info.entries, finish: info.finish };
}
