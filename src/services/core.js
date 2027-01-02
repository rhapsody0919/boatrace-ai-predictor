// src/services/supabaseDataService.js から scripts/maintenance/split-data-layer.mjs で字のまま移した（領域: core）。
// 本体の字下げは元のまま。手で直すときは普通の関数として直してよい

import { getTodayJST } from "../utils/dateUtils.js";
import { supabase } from "./supabaseClient.js";
import { tallyWinPlaceShow } from "../utils/racerConditionStats.js";
import { fetchAllInChunks } from "./fetchAllPages.js";
import { CACHE_TTL, PAST_RACE_CACHE_TTL } from "../pure/cacheTtl.js";
import {
  abandonRequest,
  withCache,
  cachedAt,
  clearCache,
  setRequestScope,
  inflightFor,
} from "./cacheQueries.js";

// Edge API のベースURL（本番環境では同一オリジン）
export const EDGE_API_BASE = "";

export { CACHE_TTL, PAST_RACE_CACHE_TTL };

// 控え（withCache・cachedAt・clearCache）は cacheQueries.js。呼び手は core.js から読む
export { abandonRequest, withCache, cachedAt, clearCache, setRequestScope, inflightFor };

// 配列を指定サイズごとに分割する（Supabase の in() 上限対策）
export function chunkArray(array, size) {
  const chunks = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
}

// fetchAllByIn のページングで使う、テーブルごとの一意な並び（主キー）。ORDER BY が無いと、PostgreSQL は
// 行の順序を保証しないため、.range() のページの境目で行が重複・欠落しうる（BOA-595。races では BOA-301 で
// 実際に起きた）。ここに無いテーブルを渡すと例外にする（並びを決めずにページングさせない）
export const FETCH_ALL_BY_IN_ORDER = Object.freeze({
  races: ["race_id"],
  race_results: ["race_id"],
  race_conditions: ["race_id"],
  race_entries: ["race_id", "boat_number"],
  exhibition_data: ["race_id", "boat_number"],
  race_start_timings: ["race_id", "boat_number"],
  race_original_exhibition_values: ["race_id", "boat_number", "kind"],
});

/**
 * 表の読みの応答が配列でなければ throw する。0件は [] が返るので、配列でないのは本文が null の 5xx 等の失敗
 * （supabase-js は例外にしない）。控えを持たない読みの本体で使う（失敗を「0件」にしない）
 */
export function requireRows(data, label) {
  if (!Array.isArray(data)) throw new Error(`${label} の応答が配列でない`);
  return data;
}

// fetchAllByIn が1回の in() に入れる値の数。値が多いと URL が長すぎて要求が落ちる
// （BOA-1051。2026-10-25 の本番の実測: race_id 800件・URL 約15.4KB は通り、850件・約16.3KB で fetch failed）。
// 選手単位の730日窓は1人で最大約1460走になりうるので、分けて読む（fetchAllInChunks）
const FETCH_ALL_BY_IN_CHUNK_SIZE = 300;

export async function fetchAllByIn(table, select, column, values, { strict = false } = {}) {
  const orderKeys = FETCH_ALL_BY_IN_ORDER[table];
  if (!orderKeys) {
    throw new Error(
      `fetchAllByIn: ${table} の並び（主キー）が FETCH_ALL_BY_IN_ORDER に無い`,
    );
  }
  // 呼び出しはどれも並びの先頭の列（race_id）で in() する（verify-fetch-all-by-in-order が検査）ので、
  // 分けて読んでつないだ結果は、分けずに読んだときと同じ並びになる
  return fetchAllInChunks(
    values,
    FETCH_ALL_BY_IN_CHUNK_SIZE,
    (chunk, from, to) => {
      let query = supabase.from(table).select(select).in(column, chunk);
      for (const key of orderKeys) query = query.order(key);
      const page = query.range(from, to);
      return strict ? page.then((res) => ({ data: requireRows(res.data, table) })) : page;
    },
  );
}

/**
 * race_id（YYYY-MM-DD-VV-RR）のレースが、今日（JST）より前に行われたか。
 * 過去レースのモーター成績は、再計算せず出走表時点の公式値を出す（BOA-329、
 * 2026-09-29 ユーザー判断(c)）。今日を起点に集計するとレース後のデータが
 * 混ざり、入れ替え前のレースでは別モーターのデータになるため
 */
export function isPastRace(raceId) {
  return raceId.slice(0, 10) < getTodayJST();
}

/** 会場コード→1コース勝率の取得の本体。失敗は throw（失敗を見分ける呼び手が使う） */
export async function fetchVenueWinRates() {
  if (!supabase) throw new Error("Supabase client not initialized");
  const { data } = await supabase.from("venues").select("code, avg_first_win_rate");
  // 本文が null の 5xx は、supabase-js が例外にせず data: null で返す
  if (!Array.isArray(data)) throw new Error("会場の勝率の応答が配列でない");
  return Object.fromEntries(data.map((v) => [v.code, v.avg_first_win_rate]));
}

/**
 * 会場別1コース勝率（イン崩れ指数バッジの補助値）を取得する。
 *
 * ここは**意図的に失敗を飲む数少ない例外**（.claude/rules/frontend-data-fetch.md §2）。
 * レース一覧そのものはEdge API/predictionsから取得済みで、この値は
 * バッジに添える参考値でしかない。例外を上流に流すと、補助値の失敗で
 * レース一覧全体が表示できなくなる（2026-09-23、BOA-359の対応中に
 * E2E「失敗はキャッシュされず、再読み込みで取得がやり直されて一覧が表示される」
 * が実際にこれを検知した）。
 * 失敗時は空マップを返し、バッジ側が値なしとして扱う。
 */
export async function fetchVenueWinRateMap() {
  if (!supabase) return {};
  try {
    return await fetchVenueWinRates();
  } catch (error) {
    console.error(
      "会場別1コース勝率(補助値)取得エラー:",
      error?.message ?? String(error),
    );
    return {};
  }
}

/**
 * PostgRESTが返す「権限が無い」エラーか。
 * PostgreSQLの insufficient_privilege（42501）のほか、GRANTが無いテーブルへの
 * アクセスは PostgREST が 401/42501 や "permission denied for table ..." で返す
 */
export function isPermissionDeniedError(error) {
  if (!error) return false;
  if (error.code === "42501") return true;
  return /permission denied/i.test(error.message ?? "");
}

/**
 * 会場・枠番のどちらか一方だけを固定し、固定していない方でグループ化した
 * 成績一覧を返す（BOA-159 Phase2、ADR-0063）。「会場だけ選んだら、その会場
 * 限定の枠番別成績を一覧で比較したい」というニーズに応える。
 * 会場・枠番どちらも未固定/どちらも固定のケースはaggregateRacerVenueBoatStats
 * を使う（本関数は「どちらか一方だけ固定」のケース専用）。
 * @param {Array} history - getRacerRaceHistory()の戻り値
 * @param {{venueCode?: number, boatNumber?: number}} fixed - 固定する軸（片方のみ指定）
 * @param {"venue"|"boat"} groupBy - グループ化する軸（固定していない方）
 * @param {string|null} raceGrade
 * @param {string|null} raceStage
 */
export function aggregateRacerCrossStats(
  history,
  fixed,
  groupBy,
  raceGrade,
  raceStage,
) {
  const groups = new Map();

  for (const row of history ?? []) {
    if (fixed.venueCode && row.venueCode !== fixed.venueCode) continue;
    if (fixed.boatNumber && row.boatNumber !== fixed.boatNumber) continue;
    if (raceGrade && row.raceGrade !== raceGrade) continue;
    if (raceStage && row.raceStage !== raceStage) continue;

    const key = groupBy === "venue" ? row.venueCode : row.boatNumber;
    if (!groups.has(key)) {
      groups.set(key, { n: 0, win: 0, top2: 0, top3: 0 });
    }
    const g = groups.get(key);
    g.n += 1;
    tallyWinPlaceShow(g, row);
  }

  return [...groups.entries()]
    .map(([key, g]) => ({
      key,
      n: g.n,
      win: g.win,
      top2: g.top2,
      top3: g.top3,
      winRate: g.n > 0 ? g.win / g.n : null,
      top2Rate: g.n > 0 ? g.top2 / g.n : null,
      top3Rate: g.n > 0 ? g.top3 / g.n : null,
    }))
    .sort((a, b) => a.key - b.key);
}
