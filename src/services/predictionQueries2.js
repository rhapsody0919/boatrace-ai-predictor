// src/services/supabaseDataService.js から scripts/maintenance/split-data-layer.mjs で字のまま移した（領域: prediction）。
// 本体の字下げは元のまま。手で直すときは普通の関数として直してよい

import { takeEarlyFetch } from "../pure/articlePreload.js";
import { supabase } from "./supabaseClient.js";
import { isUpstreamFailure } from "../pure/relayFetch.js";
import { toWakuRacerStats } from "../utils/racerStats.js";
import { EDGE_API_BASE, fetchVenueWinRates, withCache } from "./core.js";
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

// フォールバック: Edge API と同じ RPC を Supabase へ直接呼び、同じ transformEdgeResponse で整形する。
// 以前は別実装のネストクエリで、RPCとの二重実装が乖離し、片方にだけ項目が入る不具合が
// 繰り返された（BOA-304・BOA-254・BOA-114）。経路が違っても、出力は1つの実装から作る（BOA-355）
async function fetchPredictionsByRpc(date, light) {
  if (!supabase) throw new Error("Supabase client not initialized");
  const rpcName = light
    ? "get_predictions_by_date_light"
    : "get_predictions_by_date";
  const { data: rpcData } = await supabase.rpc(rpcName, {
    target_date: date,
  });
  // この関数は0件の日も {date, …, races: []} を返す（docs/db-migration/157_rpc_in_caution.sql）。races が無いのは
  // 本文が null の 5xx 等の失敗で、「0件」にすると開催なしに化ける
  if (!Array.isArray(rpcData?.races)) throw new Error("予想の直の RPC の応答に races が無い");
  return rpcData;
}

/**
 * 予測データを取得（predictions/YYYY-MM-DD.json形式で返す）
 * Phase 2: Edge API経由でCDNキャッシュを活用
 *
 * この関数は取得の本体（控えを持たない。失敗は throw）。画面の旧い入口は getPredictions。
 * 会場の勝率（補助値）だけの失敗は投げず、結果に venueRatesFailed を付ける（ADR-0126）
 */
export async function fetchPredictions(date, { light = false } = {}) {
  // 会場の勝率は予想の本文を受け取るのと並べて読む。呼ぶのは応答が成功と分かってから（上流の失敗の時に、
  // 弱った DB への読みを足さない。ADR-0116 決定4）。直の RPC に落ちた時も同じ読みを使い回す
  let venueRates = null;
  let venueRatesFailed = false;
  const fetchVenueRatesOnce = () =>
    (venueRates ??= fetchVenueWinRates().catch((error) => {
      console.error("会場別1コース勝率(補助値)取得エラー:", error?.message ?? String(error));
      venueRatesFailed = true;
      return {};
    }));
  const shape = async (data) => {
    const out = transformEdgeResponse(data, date, await fetchVenueRatesOnce());
    return venueRatesFailed ? { ...out, venueRatesFailed: true } : out;
  };

  // Phase 2: まずEdge APIを試行（CDNキャッシュ活用）
  let upstreamFailure = null;
  const lightParam = light ? "?light=true" : "";
  try {
    const url = `${EDGE_API_BASE}/api/predictions/${date}${lightParam}`;
    // レースの画面を直に開いた時は head の script が先に取り始めている（src/pure/articlePreload.js）
    const edgeResponse = await (takeEarlyFetch(url, (u) => fetch(u), globalThis) ?? fetch(url));
    if (edgeResponse.ok) {
      fetchVenueRatesOnce();
      const edgeData = await edgeResponse.json();
      if (edgeData.races && edgeData.races.length > 0) {
        console.log(
          `[getPredictions] Edge API success: ${edgeData.races.length} races${light ? " (light)" : ""}`,
        );
        // Edge APIはvenuesテーブルをjoinしないためvenueWinRateを別途取得
        return await shape(edgeData);
      }
    } else if (isUpstreamFailure(edgeResponse)) {
      upstreamFailure = edgeResponse;
    }
  } catch (edgeError) {
    console.log(
      "[getPredictions] Edge API failed, falling back to direct query:",
      edgeError.message,
    );
  }
  // DB が原因の失敗。下の直の RPC は弱った DB に同じ読みを重ねるので呼ばない（ADR-0116 決定4）
  if (upstreamFailure) throw new Error(`/api/predictions が ${upstreamFailure.status} を返した`);

  return shape(await fetchPredictionsByRpc(date, light));
}

export function getPredictions(date, { light = false } = {}) {
  const cacheKey = light ? `predictions-light-${date}` : `predictions-${date}`;
  return withCache(cacheKey, async () => {
    try {
      return await fetchPredictions(date, { light });
    } catch (error) {
      console.error("[getPredictions] 取得エラー:", error);
      return buildFetchFailedPredictions(date);
    }
  });
}
