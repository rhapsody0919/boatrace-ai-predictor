/**
 * RPC get_racer_runs（マイグレーション 212・213、ADR-0113）の行を、6表の行の形へ戻す（純関数）。
 * 整形は今までどおり buildRacerScopedRaceRows（src/services/racerScopedRaceRows.js）の1か所で行う。
 *
 * get_racer_runs の1行は、選手の走（run_facts の列）に、レースの列（race: race_facts）と同じレースの艇（boats: run_facts の
 * 6艇の進入・ST・F・着欄・展示）を添えた物。古い読み（race_entries・races・race_results・race_start_timings・exhibition_data・
 * race_conditions）との違い（R-34、オーナーが前後を見て決めた、2026-12-03）:
 * - 期間は facts の本体の期間（2025-12-03〜）。呼び手が p_from で切る
 * - 進入（actual_course_N）は各艇の run_facts.course（本番 ST の進入 → K ファイルの進入の順）。古い読みは K ファイルの進入だけで、
 *   K に進入の無い艇（出遅れ等）・K の同期の前の日の走をコース別の集計に入れなかった
 * - ST の行は着欄のある艇だけ作る。run_facts は出走表の全艇にあり、ST の行が無い艇は着欄が空（古い読みは行が無い）。
 *   行が無い艇は整形が欠場とみなす（他艇の行はあるのに自艇だけ無い）ので、空の行を作るとその判定が変わる
 * - 他艇の出遅れの印は持たない（整形は自艇の出遅れだけを読む。自艇は走の行の is_late_start）
 * - グレードは呼び手が渡す（gradeOf）。race_facts.race_grade は勝率の点の格で、races.race_grade の写しではない
 * - 古い期間（kb、〜2025-12-02）を読むための揃え（G2 の照らし、窓口の本番の読み 2026-12-03）:
 *   - 同着（dead_heat）: finish_order は同着を艇番の順に詰めるので、1着の同着の2艇目が rank2 に入り勝ちに数えられない。
 *     選手の艇を本人の着（finish_rank）の位置へ入れ替える（同じ着の艇とだけ。同着でなければ並びは変わらない）
 *   - F の ST: kb は負（-0.01 等）、本体は正で持つ。F の艇は絶対値にそろえる（表の「F.01」）
 *   - 波高: 条件の軸は時点の違う値を混ぜない（ADR-0113 決定6）。発走前の値（before_race）の行は波高を持たせない
 *   - 着欄の記号: kb には 転・落・妨・エ・不・沈・失 が無く、その走は記号の無い着外になる（直さない。注記の対象）
 */

// 条件の軸に数える気象の出所（K ファイル・結果ページ）。before_race は数えない
const CONDITION_SOURCES = new Set(["k_file", "race_result"]);

const rankKeys = [1, 2, 3, 4, 5, 6].map((n) => `rank${n}`);

const courseOf = (run, boatNumber) =>
  (run.boats ?? []).find((b) => b.boat_number === boatNumber)?.course ?? null;

const finishRankOf = (run, boatNumber) =>
  (run.boats ?? []).find((b) => b.boat_number === boatNumber)?.finish_rank ?? null;

/** 着の並び。同着のレースでは選手の艇を本人の着の位置へ（そこに同じ着の艇がいるときだけ）入れ替える */
const finishOrderOf = (run) => {
  const order = [...(run.race?.finish_order ?? [])];
  const at = order.indexOf(run.boat_number);
  const want = (run.finish_rank ?? 0) - 1;
  if (run.race?.dead_heat !== true || at < 0 || want < 0 || want >= order.length || at === want) return order;
  if (finishRankOf(run, order[want]) !== run.finish_rank) return order;
  [order[at], order[want]] = [order[want], order[at]];
  return order;
};

const resultOf = (run) => {
  const race = run.race ?? {};
  const order = finishOrderOf(run);
  return {
    race_id: run.race_id,
    ...Object.fromEntries(rankKeys.map((key, i) => [key, order[i] ?? null])),
    race_status: race.race_status ?? null,
    ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`actual_course_${n}`, courseOf(run, n)])),
    winning_technique: race.technique ?? null,
    payout_win: race.payout_win ?? null,
  };
};

const startTimingOf = (run, boat) => ({
  race_id: run.race_id,
  boat_number: boat.boat_number,
  start_timing: boat.is_flying === true && boat.start_timing < 0 ? -boat.start_timing : boat.start_timing,
  is_flying: boat.is_flying,
  is_late_start: boat.boat_number === run.boat_number ? run.is_late_start : null,
  finish_mark: boat.finish_mark,
  entry_course: boat.course,
});

/**
 * 走のレースのグレード（tablesFromRacerRuns の gradeOf）。古い読みの races.race_grade と同じ値は race_facts.official_grade
 * （本体は officialOverride ?? races.race_grade、kb はその日の格。マイグレーション 223）。race_facts.race_grade は勝率の点の格で使わない
 */
export const officialGradeOf = (run) => run.race?.official_grade ?? null;

/**
 * @param {Array<object>} runs get_racer_runs の行（race_id の順）
 * @param {(run: object) => string|null} gradeOf 走のレースのグレード
 * @returns {{ entries: Array<object>, raceRows: Array<object>, resultRows: Array<object>,
 *   startTimingRows: Array<object>, exhibitionRows: Array<object>, conditionRows: Array<object> }}
 *   buildRacerScopedRaceRows の入力
 */
export function tablesFromRacerRuns(runs, gradeOf) {
  // 同じレースに同じ選手の走が2つあっても、レース単位の行は1回だけ作る（racerScopedRunTables.js と同じ）
  const races = [...new Map(runs.map((run) => [run.race_id, run])).values()];
  return {
    entries: runs.map((run) => ({
      race_id: run.race_id,
      boat_number: run.boat_number,
      grade: run.racer_class ?? null,
      f_count: run.f_count ?? null,
    })),
    raceRows: races.map((run) => ({
      race_id: run.race_id,
      race_date: run.race_date,
      venue_code: run.race?.venue_code ?? null,
      race_grade: gradeOf(run),
    })),
    // 1着の無いレースは整形が使わない（isUsableRaceResult）ので、着の並びのあるレースだけ作る
    resultRows: races.filter((run) => run.race?.finish_order != null).map(resultOf),
    startTimingRows: races.flatMap((run) =>
      (run.boats ?? []).filter((b) => b.finish_mark != null).map((b) => startTimingOf(run, b)),
    ),
    exhibitionRows: races.flatMap((run) =>
      (run.boats ?? [])
        .filter((b) => b.exhibition_time != null)
        .map((b) => ({ race_id: run.race_id, boat_number: b.boat_number, exhibition_time: b.exhibition_time })),
    ),
    conditionRows: races.map((run) => ({
      race_id: run.race_id,
      race_stage: run.race?.stage_raw ?? null,
      race_title: run.race?.race_title ?? null,
      wave_height: CONDITION_SOURCES.has(run.race?.condition_source) ? (run.race?.wave_height ?? null) : null,
      series_day: run.race?.series_day ?? null,
      is_final_day: run.race?.is_final_day ?? null,
    })),
  };
}
