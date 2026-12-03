/**
 * kb_archive_*（K/B ファイル、〜2025-12-02）の1レースから、race_facts・run_facts の行を組み立てる（ADR-0113、
 * docs/design/past-data-backfill/db-draft.md §1・§2）。読み書きはしない純関数。書き手（CLI）が kb_archive を読んで渡す。
 *
 * - 全行が同じ列を持つ（RACE_FACT_COLUMNS・RUN_FACT_COLUMNS。キーのそろわない行で PostgREST が NULL を書く事故を避ける）
 * - グレードと種別は書き手が決めて渡す（ADR-0104 決定4 の補正は racerCareerSeries.js の gradeOverridesOf）
 * - 優勝戦は isCareerFinalStage（isFinalStage の v2 ＋ オオムラGP・関ヶ原決戦。190 の集計と同じ判定）で決める
 *   （kb_archive_races.stage_kind・is_final_day は使わない。ADR-0104 決定3）
 * - 着は成績コード（finish_raw）から finishMarkFromCode で出す（本体の結果ページの着欄と 8,805艇で一致）
 * - kb に無い列（気温・水温・潮位・複勝の払戻・チルト・オリジナル展示）は NULL。後の段で書き手が同じ関数を通して埋める
 * - 風の扇形（wind_sector）は K の8方位と風速から src/pure/windSector.js で決める（docs/design/data-gaps/plan.md §3.1）
 * - racer_ids・finish_order（マイグレーション 213）は渡された艇の行から作る。finish_order は着の順で、同着は艇番の順に詰める（dead_heat で知らせる）
 * - field_gender（マイグレーション 215）は欠場（着欄「欠」）を除いた艇の選手の性別（racer_sex、書き手が sexById で渡す）から fieldGenderOf で決める
 */
import { isCareerFinalStage } from "../../src/pure/racerCareerStats.js";
import { finishMarkFromCode } from "./kbGapFill.js";
import { KB_FIRST_DATE, KB_LAST_DATE } from "./kbArchiveBoundary.js";
import { windSectorOf } from "../../src/pure/windSector.js";

/**
 * 組み立ての規則を変えたら上げる（facts の行の rule_version）。表ごとに持つ: upsertChangedRows は変わった行を全列で書くので、
 * 片方の規則で共通の版を上げると、もう片方の全行（kb の run_facts 約221万艇）も書き直す（data-gaps plan.md §3.1）
 * - race 3: wind_sector と、kb の series_kind（race_series の節から）を入れた（2026-11-28）
 * - race 4: field_gender（215）を入れた（2026-12-01、data-gaps plan.md §3.2）
 * - race 5: official_grade（223）と refund_boats（222）を入れた（2026-12-03、db-draft race-facts-refund-boats）
 */
export const RACE_FACTS_RULE_VERSION = 5;
export const RUN_FACTS_RULE_VERSION = 2;

export const RACE_FACT_COLUMNS = Object.freeze([
  "race_id", "era", "race_date", "venue_code", "race_number", "race_title", "series_day", "is_final_day",
  "race_grade", "official_grade", "series_kind", "field_gender", "stage_raw", "is_final", "deadline_time", "weather", "wind_speed", "wave_height",
  "wind_sector", "condition_source", "temperature", "water_temperature", "tide_cm", "tide_phase", "technique",
  "dead_heat", "payout_win", "payout_place_1", "payout_place_2", "payout_3tan", "combo_3tan", "payout_3fuku",
  "has_result", "race_status", "refund_boats", "racer_ids", "finish_order", "rule_version",
]);

export const RUN_FACT_COLUMNS = Object.freeze([
  "race_id", "boat_number", "era", "race_date", "racer_id", "racer_class", "f_count", "motor_number", "course",
  "start_timing", "is_flying", "is_late_start", "finish_code", "finish_mark", "finish_rank", "exhibition_time",
  "weight", "weight_source", "tilt", "parts_changed", "oriten_lap", "oriten_turn", "oriten_straight", "rule_version",
]);

const RACE_ID = /^(\d{4}-\d{2}-\d{2})-(\d{2})-(\d{2})$/;
const dateText = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d));
const orNull = (v) => (v === undefined ? null : v);
const inCourse = (v) => (Number.isInteger(v) && v >= 1 && v <= 6 ? v : null);

/** race_id と列が食い違う・kb の期間の外なら、意味のある文で throw する（facts の CHECK に当たる前に止める） */
function assertKbRace(race) {
  const m = RACE_ID.exec(race.race_id ?? "");
  if (!m) throw new Error(`kb の race_id の形が違う: ${race.race_id}`);
  const date = dateText(race.race_date);
  if (m[1] !== date || Number(m[2]) !== race.venue_code || Number(m[3]) !== race.race_number) {
    throw new Error(`kb の race_id と列が食い違う: ${race.race_id}（${date}・${race.venue_code}・${race.race_number}）`);
  }
  if (date < KB_FIRST_DATE || date > KB_LAST_DATE) {
    throw new Error(`kb の期間（${KB_FIRST_DATE}〜${KB_LAST_DATE}）の外: ${race.race_id}`);
  }
  return date;
}

/** 同じ会場で日付を含む節（始まりの遅い方）。race_series は節ごとの1行。kb と main で同じ当て方にする（data-gaps plan.md §3.1） */
export function seriesFinder(series) {
  return (race) =>
    series
      .filter((s) => s.venue_code === race.venue_code && s.start_date <= dateText(race.race_date) && dateText(race.race_date) <= s.end_date)
      .sort((a, b) => (a.start_date < b.start_date ? 1 : -1))[0] ?? null;
}

/** 艇番の順（1〜6）の選手の登録番号（マイグレーション 213 の race_facts.racer_ids）。欠けた艇は null */
export function racerIdsOf(rows) {
  const ids = [null, null, null, null, null, null];
  for (const r of rows) {
    if (Number.isInteger(r.boat_number) && r.boat_number >= 1 && r.boat_number <= 6) ids[r.boat_number - 1] = orNull(r.racer_id);
  }
  return ids;
}

/**
 * 出走した艇（absent が true の艇を除く）の選手の性別（racer_sex.sex: 1=男・2=女）から、レースの区分（race_facts.field_gender）を決める。
 * 全員女子 female・全員男子 male・混ざれば mixed。艇が1つも無い・1艇でも登番か性別が分からなければ null（data-gaps plan.md §3.2）
 * @param {Array<{racer_id: number|null, absent: boolean}>} boats
 * @param {Map<number, number>} sexById
 */
export function fieldGenderOf(boats, sexById) {
  const sexes = boats.filter((b) => !b.absent).map((b) => (b.racer_id == null ? undefined : sexById.get(b.racer_id)));
  if (sexes.length === 0 || sexes.some((x) => x !== 1 && x !== 2)) return null;
  if (sexes.every((x) => x === 2)) return "female";
  return sexes.every((x) => x === 1) ? "male" : "mixed";
}

/** 着の付いた艇を (着, 艇番) の順に並べた6本（race_facts.finish_order）。同着は艇番の順に詰める。着が1つも無ければ null */
export function finishOrderOf(runs) {
  const ranked = runs.filter((r) => Number.isInteger(r.rank)).sort((a, b) => a.rank - b.rank || a.boat_number - b.boat_number);
  if (ranked.length === 0) return null;
  return [0, 1, 2, 3, 4, 5].map((i) => ranked[i]?.boat_number ?? null);
}

/**
 * @param {object} race kb_archive_races の行
 * @param {object|null} venueDay kb_archive_venue_days の行（無ければ題・日目は NULL）
 * @param {{ grade: string|null, officialGrade?: string|null, seriesKind: string|null, boats?: object[], sexById?: Map<number, number> }} meta
 *   書き手が決めたグレード・公式の格（split の補正 → その日の格。raceFactsKbJob.js）・種別、
 *   そのレースの kb_archive_boats の行、選手の性別（racer_sex の racer_id → sex。渡さなければ field_gender は null）
 */
export function buildKbRaceFact(race, venueDay, { grade, officialGrade = null, seriesKind, boats = [], sexById = new Map() }) {
  const date = assertKbRace(race);
  const hasCondition = [race.weather, race.wind_speed, race.wave_height].some((v) => v != null);
  return {
    race_id: race.race_id,
    era: "kb",
    race_date: date,
    venue_code: race.venue_code,
    race_number: race.race_number,
    race_title: orNull(venueDay?.title),
    series_day: orNull(venueDay?.series_day),
    is_final_day: orNull(venueDay?.is_final_day),
    race_grade: orNull(grade),
    official_grade: orNull(officialGrade),
    series_kind: orNull(seriesKind),
    field_gender: fieldGenderOf(
      boats.map((b) => ({ racer_id: orNull(b.racer_id), absent: b.finish_raw != null && finishMarkFromCode(b.finish_raw)?.finish_mark === "欠" })),
      sexById,
    ),
    stage_raw: orNull(race.stage),
    is_final: race.stage == null ? null : isCareerFinalStage(race.stage),
    deadline_time: orNull(race.deadline_time),
    weather: orNull(race.weather),
    wind_speed: orNull(race.wind_speed),
    wave_height: orNull(race.wave_height),
    wind_sector: windSectorOf({ era: "kb", venueCode: race.venue_code, direction: race.wind_direction ?? null, speed: race.wind_speed ?? null, hasCondition }),
    condition_source: hasCondition ? "k_file" : null,
    temperature: null,
    water_temperature: null,
    tide_cm: null,
    tide_phase: null,
    technique: orNull(race.technique),
    dead_heat: race.dead_heat === true,
    payout_win: orNull(race.payout_win),
    payout_place_1: null,
    payout_place_2: null,
    payout_3tan: orNull(race.payout_3tan),
    combo_3tan: orNull(race.combo_3tan),
    payout_3fuku: orNull(race.payout_3fuku),
    has_result: race.has_result === true,
    race_status: null,
    refund_boats: null, // kb_archive に返還艇の列が無い
    racer_ids: racerIdsOf(boats),
    finish_order: finishOrderOf(
      boats.map((b) => ({ boat_number: b.boat_number, rank: b.finish_raw == null ? null : finishMarkFromCode(b.finish_raw)?.finish_rank ?? null })),
    ),
    rule_version: RACE_FACTS_RULE_VERSION,
  };
}

/**
 * @param {object} race kb_archive_races の行
 * @param {object[]} boats そのレースの kb_archive_boats の行
 */
export function buildKbRunFacts(race, boats) {
  const date = assertKbRace(race);
  return boats.map((b) => {
    if (b.race_id !== race.race_id) throw new Error(`別のレースの艇が混ざった: ${b.race_id}（${race.race_id}）`);
    if (!Number.isInteger(b.boat_number) || b.boat_number < 1 || b.boat_number > 6) {
      throw new Error(`艇番が 1〜6 でない: ${race.race_id} ${b.boat_number}`);
    }
    const mark = b.finish_raw == null ? null : finishMarkFromCode(b.finish_raw);
    return {
      race_id: race.race_id,
      boat_number: b.boat_number,
      era: "kb",
      race_date: date,
      racer_id: orNull(b.racer_id),
      racer_class: orNull(b.class),
      f_count: null,
      motor_number: orNull(b.motor_number),
      course: inCourse(b.course),
      start_timing: orNull(b.start_timing),
      is_flying: orNull(b.is_flying),
      is_late_start: orNull(b.is_late_start),
      finish_code: orNull(b.finish_raw),
      finish_mark: mark?.finish_mark ?? null,
      finish_rank: mark?.finish_rank ?? null,
      exhibition_time: orNull(b.exhibition_time),
      weight: orNull(b.weight),
      weight_source: b.weight == null ? null : "b_file",
      tilt: null,
      parts_changed: null,
      oriten_lap: null,
      oriten_turn: null,
      oriten_straight: null,
      rule_version: RUN_FACTS_RULE_VERSION,
    };
  });
}
