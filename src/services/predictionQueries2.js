// src/services/supabaseDataService.js から scripts/maintenance/split-data-layer.mjs で字のまま移した（領域: prediction）。
// 本体の字下げは元のまま。手で直すときは普通の関数として直してよい

import { supabase } from "./supabaseClient.js";
import { isUpstreamFailure } from "../pure/relayFetch.js";
import { toWakuRacerStats } from "../utils/racerStats.js";
import { EDGE_API_BASE, fetchVenueWinRateMap, withCache } from "./core.js";
import {
  VENUE_NAMES,
  buildFetchFailedPredictions,
  buildRaceResult,
  generateReasoning,
} from "./predictionQueries.js";

// 艇番順の選手一覧を作る（艇番順。廃止した3モデルの点 aiScore は /api が返さないので持たない。BOA-1110）
function createPlayers(entries) {
  return entries.map((e) => ({
    number: e.number,
    name: e.name,
    racerId: e.racerId ?? null,
    grade: e.grade,
    age: e.age,
    winRate: String(e.winRate || ""),
    localWinRate: String(e.localWinRate || ""),
    global2Rate: e.global2Rate != null ? String(e.global2Rate) : null,
    motorNumber: e.motorNumber,
    motor2Rate: String(e.motor2Rate || ""),
    boatNumber: e.boatNumber,
    boat2Rate: String(e.boat2Rate || ""),
  }));
}

// turnPrediction に patterns を補う（無ければ単一パターンから作る）
function normalizeTurnPrediction(rawTurn) {
  return rawTurn
    ? {
        ...rawTurn,
        patterns: rawTurn.patterns || [
          {
            technique: rawTurn.technique,
            winnerCourse: rawTurn.winnerCourse,
            probability: rawTurn.probability,
          },
        ],
      }
    : null;
}

// 予測データ（モデル別）
function buildModelPredictions(predictions, entries) {
  const result = {};
  for (const [modelId, pred] of Object.entries(predictions)) {
    if (!pred) continue;
    // 廃止した3モデルの点（aiScoreStandard/SafeBet/UpsetFocus）は /api/predictions が返さない（BOA-1110）。
    // RPC 直のフォールバックでも同じ形にするため、ここでも読まない（aiScore=0、並びは艇番順のまま）
    const players = createPlayers(entries);
    const topPickPlayer = players.find((p) => p.number === pred.topPick);
    result[modelId] = {
      topPick: pred.topPick,
      top3: pred.top3 || [pred.topPick],
      confidence: Number(pred.confidence) || 0,
      players,
      reasoning: generateReasoning(topPickPlayer, modelId),
    };
  }
  return result;
}

// unifiedモデル（AI予想モデル大規模改修）: turnPrediction/volatilityPercentile/reasonsは
// 019マイグレーション時点でturnPredictionのみRPCから汎用的に取得できていたが、
// volatilityPercentile/volatilityReasonsは031マイグレーション未適用の間はundefinedになる
// （docs/db-migration/031_add_unified_fields_to_predictions_rpc.sql参照、SUPABASE_ACCESS_TOKEN
// 失効中のため2026-08-13時点で未適用。適用後はEdge API経由でも取得できるようになる）
function buildUnified(unifiedRaw, modelPredictions) {
  return {
    topPick: unifiedRaw.topPick,
    top2nd: unifiedRaw.top3?.[1] ?? null,
    players: modelPredictions.unified?.players || [],
    turnPrediction: normalizeTurnPrediction(unifiedRaw.turnPrediction || null),
    volatilityPercentile: unifiedRaw.volatilityPercentile ?? null,
    volatilityPercentileIsFallback:
      unifiedRaw.volatilityPercentileIsFallback ?? null,
    volatilityReasons: unifiedRaw.volatilityReasons || [],
  };
}

// レースの基本項目（会場・開催情報・気象・イン崩れ・荒れ度）。キーの並びは元のまま
function buildRaceMeta(race, venueWinRateMap) {
  return {
    raceId: race.raceId,
    venue: race.venue || VENUE_NAMES[race.venueCode] || `会場${race.venueCode}`,
    venueCode: race.venueCode,
    raceNumber: race.raceNumber,
    startTime: race.startTime || "",
    cancellationStatus: race.cancellationStatus ?? null,
    raceGrade: race.raceGrade ?? null,
    raceTitle: race.raceTitle ?? null,
    seriesDay: race.seriesDay ?? null,
    isFinalDay: race.isFinalDay ?? null,
    raceStage: race.raceStage ?? null,
    // 直前情報タブの気象カード用（BOA-304）。get_predictions_by_date/_light RPC
    // （066マイグレーション）が UI 用の形で既に組み立てて返すため、そのまま渡すだけでよい
    // （Edge API が失敗したときも同じ RPC を直接呼ぶ。BOA-355）
    weather: race.weather ?? null,
    // BOA-822 イン崩れ注意度（RPC 157。unified の feature_contributions.inCaution をそのまま）。
    // 画面は raceData.unified からは読まず、この値だけを読む。157 の適用前・値が無いレースは null
    inCaution: race.inCaution ?? null,
    volatility: race.volatility
      ? {
          ...race.volatility,
          venueWinRate: venueWinRateMap[race.venueCode] ?? null,
        }
      : null,
  };
}

// レース1件をフロント期待形式にする（キーの並びは元のまま）
function transformRace(race, venueWinRateMap) {
  const entries = race.entries || [];
  const predictions = race.predictions || {};

  // turnPrediction を取得（standardの予測に含まれる）
  const stdPred = predictions.standard;
  const turnPrediction = normalizeTurnPrediction(
    stdPred?.turnPrediction || null,
  );

  const raceData = {
    ...buildRaceMeta(race, venueWinRateMap),
    turnPrediction,
    racerStats: toWakuRacerStats(stdPred?.racerStats),
    exhibitionData:
      race.exhibitionData?.map((ed) => ({
        boat_number: ed.boatNumber,
        exhibition_time: ed.exhibitionTime,
        start_timing: ed.startTiming,
      })) || null,
    // モデル非依存の選手一覧（race_entriesから直接構築、DataRaceTable等がunifiedモデルの
    // predictions行が無い過去日付でも表示できるようにするため）
    players: createPlayers(entries),
  };

  raceData.predictions = buildModelPredictions(predictions, entries);

  if (predictions.unified) {
    raceData.unified = buildUnified(predictions.unified, raceData.predictions);
  }

  // 結果データ（051マイグレーションでresultのjson_build_objectに追加したキーは
  // 既にcamelCaseのためbuildRaceResult()にそのまま渡せる）
  raceData.result = buildRaceResult(race.result);

  return raceData;
}

/**
 * Edge APIレスポンスをフロント期待形式に変換
 * Edge API(RPC)とSupabase直接クエリの構造差異を吸収する
 */
function transformEdgeResponse(edgeData, date, venueWinRateMap = {}) {
  const transformedRaces = (edgeData.races || []).map((race) =>
    transformRace(race, venueWinRateMap),
  );

  return {
    date,
    generatedAt: edgeData.generatedAt || new Date().toISOString(),
    updatedAt: edgeData.updatedAt || new Date().toISOString(),
    races: transformedRaces,
  };
}

// 公式の札を待つ上限。予測と並べて読み、遅い札で一覧と出走表を止めない（目安、根拠なし）
const RACE_LABELS_WAIT_MS = 1500;

// その日の公式の札（進入固定・安定板使用）。race_id → 配列（空は札なしを確かめた）。未取得（NULL）の行は読まない。
// 1日は最大288レース（24場×12R）なので1000行で切れない。失敗は throw（控えに残らず、次の読みで取り直す）
function getDayRaceLabels(date) {
  return withCache(`race-labels-v1-${date}`, async () => {
    if (!supabase) throw new Error("Supabase client not initialized");
    const { data } = await supabase
      .from("race_conditions")
      .select("race_id, race_labels")
      .gte("race_id", `${date}-01-01`)
      .lte("race_id", `${date}-24-12`)
      .not("race_labels", "is", null)
      .order("race_id");
    return data;
  });
}

// 札は補助の印なので、失敗・遅れでも予測は出す。null（失敗）は「未取得」と分けて withRaceLabels へ渡す
function readDayRaceLabels(date) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${RACE_LABELS_WAIT_MS}ms で届かない`)), RACE_LABELS_WAIT_MS);
  });
  return Promise.race([getDayRaceLabels(date), late])
    .catch((error) => {
      console.error("公式の札（進入固定・安定板使用）の取得エラー:", error?.message ?? String(error));
      return null;
    })
    .finally(() => clearTimeout(timer));
}

// raceLabels: 配列＝取れた、null＝未取得、キーなし＝取得の失敗
function withRaceLabels(predictions, rows) {
  if (!rows) return predictions;
  const byRace = new Map(rows.map((r) => [r.race_id, r.race_labels]));
  const races = predictions.races.map((race) => ({ ...race, raceLabels: byRace.get(race.raceId) ?? null }));
  return { ...predictions, races };
}

/**
 * 予測データに公式の札を付けて返す。札は予測の控えに入れない（札の失敗が過去の日の7日の控えに残らないように）
 */
export async function getPredictions(date, options) {
  const [predictions, labelRows] = await Promise.all([
    fetchPredictions(date, options),
    readDayRaceLabels(date),
  ]);
  return withRaceLabels(predictions, labelRows);
}

/**
 * 予測データを取得（predictions/YYYY-MM-DD.json形式で返す）
 * Phase 2: Edge API経由でCDNキャッシュを活用
 */
async function fetchPredictions(date, { light = false } = {}) {
    const cacheKey = light
      ? `predictions-light-${date}`
      : `predictions-${date}`;
    return withCache(cacheKey, async () => {
      // Phase 2: まずEdge APIを試行（CDNキャッシュ活用）
      const lightParam = light ? "?light=true" : "";
      try {
        const edgeResponse = await fetch(
          `${EDGE_API_BASE}/api/predictions/${date}${lightParam}`,
        );
        if (edgeResponse.ok) {
          const edgeData = await edgeResponse.json();
          if (edgeData.races && edgeData.races.length > 0) {
            console.log(
              `[getPredictions] Edge API success: ${edgeData.races.length} races${light ? " (light)" : ""}`,
            );
            // Edge APIはvenuesテーブルをjoinしないためvenueWinRateを別途取得
            const venueWinRateMap = await fetchVenueWinRateMap();
            return transformEdgeResponse(edgeData, date, venueWinRateMap);
          }
        } else if (isUpstreamFailure(edgeResponse)) {
          // DB が原因の失敗。下の直の RPC は弱った DB に同じ読みを重ねるので呼ばない（ADR-0116 決定4）
          return buildFetchFailedPredictions(date);
        }
      } catch (edgeError) {
        console.log(
          "[getPredictions] Edge API failed, falling back to direct query:",
          edgeError.message,
        );
      }

      // フォールバック: Edge API と同じ RPC を Supabase へ直接呼び、同じ transformEdgeResponse で整形する。
      // 以前は別実装のネストクエリで、RPCとの二重実装が乖離し、片方にだけ項目が入る不具合が
      // 繰り返された（BOA-304・BOA-254・BOA-114）。経路が違っても、出力は1つの実装から作る（BOA-355）
      if (!supabase) {
        console.error("Supabase client not initialized");
        return buildFetchFailedPredictions(date);
      }
      try {
        const rpcName = light
          ? "get_predictions_by_date_light"
          : "get_predictions_by_date";
        const { data: rpcData } = await supabase.rpc(rpcName, {
          target_date: date,
        });
        const venueWinRateMap = await fetchVenueWinRateMap();
        return transformEdgeResponse(rpcData ?? {}, date, venueWinRateMap);
      } catch (rpcError) {
        console.error("[getPredictions] RPC直接呼び出しエラー:", rpcError);
        return buildFetchFailedPredictions(date);
      }
    }); // withCache end
  }
